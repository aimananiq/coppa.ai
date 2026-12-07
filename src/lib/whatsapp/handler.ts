import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { buildSystemPrompt } from "@/lib/agents/registry";
import { routeRequest } from "@/lib/agents/router";
import { summariseRuleset } from "@/lib/academic/ruleset";
import { loadActiveRuleset } from "@/lib/academic/active-ruleset";
import { retrieveSources } from "@/lib/knowledge/retrieve.server";
import { getLlmProvider, ProviderUnavailableError, type ChatTurn } from "@/lib/ai";
import { downloadMedia, sendText, markAsRead, type DocumentInfo, type EvolutionConfig } from "./evolution";

import { log } from "@/lib/log";

const HISTORY_LIMIT = 30;
const MAX_DOC_BYTES = 10 * 1024 * 1024;

interface HandleMessageInput {
  phone: string;
  /** Original remoteJid for replying (handles @lid format). Falls back to phone if not provided. */
  remoteJid?: string;
  text: string;
  pushName: string | null;
  messageId: string;
  institutionId: string;
  appUrl: string;
  document?: DocumentInfo | null;
}

// Track processed message IDs with timestamps to prevent duplicate processing.
// Only block duplicates within a 5-minute window — allows retries after that.
const processedMessages = new Map<string, number>();

export async function handleWhatsAppMessage(
  supabase: SupabaseClient<Database>,
  config: EvolutionConfig,
  input: HandleMessageInput,
): Promise<void> {
  const { phone, text, pushName, institutionId } = input;
  // Use remoteJid for replying — handles @lid format. Falls back to phone.
  const replyTo = input.remoteJid ?? phone;

  // 0. Dedup: skip if this exact messageId was processed in the last 5 minutes.
  const now = Date.now();
  const lastProcessed = processedMessages.get(input.messageId);
  if (lastProcessed && now - lastProcessed < 5 * 60 * 1000) {
    log.info("whatsapp.dedup_skip", { messageId: input.messageId, agoMs: now - lastProcessed });
    return;
  }
  processedMessages.set(input.messageId, now);
  // Prune entries older than 10 minutes.
  for (const [id, ts] of processedMessages) {
    if (now - ts > 10 * 60 * 1000) processedMessages.delete(id);
  }

  // 0.5. Mark message as read (human-like behavior — read before replying).
  await markAsRead(config, replyTo, input.messageId);

  // 1. Verify institution.
  const { data: institution } = await supabase.from("institutions").select("id, name").eq("id", institutionId).single();
  if (!institution) { log.error("whatsapp.institution_not_found", { institutionId }); return; }

  // 2. Find or create contact.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  let contact = await findContact(supabase, institutionId, phone);
  if (!contact) {
    const { data, error } = await db.from("whatsapp_contacts")
      .insert({ institution_id: institutionId, phone, display_name: pushName }).select("id").single();
    if (error || !data) { log.error("whatsapp.contact_create_failed", { phone: phone.slice(-4), err: error }); return; }
    contact = { id: (data as { id: string }).id, displayName: pushName };
  } else if (pushName && !contact.displayName) {
    await db.from("whatsapp_contacts").update({ display_name: pushName, updated_at: new Date().toISOString() }).eq("id", contact.id);
  }

  // 3. Find or create conversation.
  let conversationId = await findActiveConversation(supabase, contact!.id);
  if (!conversationId) {
    const { data, error } = await db.from("whatsapp_conversations")
      .insert({ institution_id: institutionId, contact_id: contact!.id, agent_id: "jarvis", title: text.slice(0, 80) })
      .select("id").single();
    if (error || !data) { log.error("whatsapp.conversation_create_failed", { err: error }); return; }
    conversationId = (data as { id: string }).id;
  }

  // 4. Extract document text if attached.
  let documentText: string | null = null;
  if (input.document) {
    try {
      await sendText(config, replyTo, "Received your document. Analyzing...");

      // Try base64 from webhook payload first (webhookBase64=true), then fallback to downloadMedia.
      let mediaData: Uint8Array | null = null;
      let mediaMimetype = input.document.mimetype;

      if (input.document.base64) {
        log.info("whatsapp.media_from_webhook_base64", { bytes: input.document.base64.length });
        // Strip data URI prefix if present (e.g., "data:application/pdf;base64,...")
        const raw = input.document.base64.includes(",") ? input.document.base64.split(",")[1]! : input.document.base64;
        mediaData = Uint8Array.from(Buffer.from(raw, "base64"));
      } else {
        log.info("whatsapp.media_fallback_download", { messageId: input.messageId.slice(0, 15) });
        const media = await downloadMedia(config, input.messageId, input.remoteJid);
        if (media) {
          mediaData = media.data;
          mediaMimetype = media.mimetype;
        }
      }

      if (!mediaData) {
        await sendText(config, replyTo, "Could not download the document from WhatsApp. Please try sending it again.");
        return;
      }
      if (mediaData.byteLength > MAX_DOC_BYTES) {
        await sendText(config, replyTo, "File too large (max 10 MB)."); return;
      }

      if (mediaMimetype === "application/pdf") {
        const { extractText: extractPdf, getDocumentProxy } = await import("unpdf");
        const pdf = await getDocumentProxy(new Uint8Array(mediaData));
        const { text: pages } = await extractPdf(pdf, { mergePages: false });
        documentText = (Array.isArray(pages) ? pages : [pages]).join("\n\n");
      } else if (mediaMimetype.includes("wordprocessingml") || mediaMimetype === "application/msword") {
        const mammoth = await import("mammoth");
        documentText = (await mammoth.extractRawText({ buffer: Buffer.from(mediaData) })).value;
      } else if (mediaMimetype.includes("spreadsheetml") || mediaMimetype.includes("ms-excel")) {
        const { extractXlsxText } = await import("./xlsx-extract");
        documentText = await extractXlsxText(new Uint8Array(mediaData));
      }
    } catch (err) {
      log.error("whatsapp.document_extract_failed", { err, phone: phone.slice(-4) });
      await sendText(config, replyTo, "Could not read the document. Please send a valid PDF, DOCX, or XLSX."); return;
    }
  }

  const fullMessage = documentText ? `${text}\n\n--- UPLOADED DOCUMENT CONTENT ---\n${documentText.slice(0, 30000)}` : text;

  // 5. Store user message.
  await db.from("whatsapp_messages").insert({
    conversation_id: conversationId, institution_id: institutionId, role: "user", content: fullMessage,
    metadata: { phone: phone.slice(-4), messageId: input.messageId, hasDocument: !!input.document, documentName: input.document?.fileName ?? null },
  });

  // 6. Load context.
  const [active, sources] = await Promise.all([
    loadActiveRuleset(supabase, institutionId),
    retrieveSources(supabase, institutionId, text),
  ]);
  const institutionContext = [`Institution: ${institution.name}.`, `Channel: WhatsApp. User: ${pushName ?? "Unknown"} (${phone.slice(-4)}).`, sources.block].filter(Boolean).join("\n");

  // =========================================================================
  // 7. DOCUMENT UPLOAD → Tenant-aware pipeline with tier limits and progress
  // =========================================================================
  if (documentText && input.document) {
    try {
      // 1. Get tenant config
      const { getTenantConfig, createTenantConfig } = await import("@/lib/tenant/config");
      const { getMonthlyGenerationCount } = await import("@/lib/tenant/events");
      const { TIER_LIMITS } = await import("@/lib/tenant/types");

      let tenantConfig = await getTenantConfig(supabase, institutionId);
      if (!tenantConfig) {
        tenantConfig = await createTenantConfig(supabase, institutionId);
      }

      // 2. Check generation limits
      const monthlyCount = await getMonthlyGenerationCount(supabase, institutionId);
      const limits = TIER_LIMITS[tenantConfig.tier];
      if (limits.maxGenerations !== -1 && monthlyCount >= limits.maxGenerations) {
        await sendText(config, replyTo,
          `Generation limit reached (${monthlyCount}/${limits.maxGenerations} this month).\n` +
          `Upgrade your plan at ${input.appUrl}/workspace/settings/subscription`);
        return;
      }

      // 3. Run pipeline
      const { runPipeline } = await import("@/lib/coursefile/pipeline");
      const result = await runPipeline({
        documentText: documentText.slice(0, 25000),
        tenantConfig,
        userId: contact!.id,
        channel: "whatsapp",
        supabase,
        onProgress: async (message) => {
          await sendText(config, replyTo, message);
        },
      });

      // 4. Send final summary
      const docList = result.results
        .map(r => `${r.passed ? "\u2713" : "\u26A0"} ${r.docType}: ${r.score}/100`)
        .join("\n");

      await sendText(config, replyTo,
        `COURSEFILE.AI \u2014 COMPLETE\n` +
        `Course: ${result.courseContext.course.code} \u2014 ${result.courseContext.course.name}\n` +
        `Quality: avg ${result.avgScore}/100\n` +
        `Cost: RM${result.costMyr.toFixed(2)}\n` +
        `Duration: ${(result.durationMs / 1000).toFixed(0)}s\n\n` +
        docList +
        (result.driveFolderUrl ? `\n\nGoogle Drive: ${result.driveFolderUrl}` : "") +
        `\n\nView all: ${input.appUrl}/workspace/coursefiles`);

      // 5. Store messages
      await db.from("whatsapp_messages").insert({
        conversation_id: conversationId, institution_id: institutionId,
        role: "assistant", agent_id: "jarvis",
        content: `Generated ${result.results.length} documents (avg ${result.avgScore}/100)`,
        metadata: { eventId: result.eventId, avgScore: result.avgScore },
      });

      await db.from("whatsapp_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
      return;

    } catch (err) {
      log.error("whatsapp.pipeline_failed", { err });
      try {
        await sendText(config, replyTo,
          `Generation error: ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}\n\nPlease try again.`);
      } catch { /* ignore */ }
      return;
    }
  }

  // =========================================================================
  // 8. Normal text conversation — single agent routing
  // =========================================================================
  const { data: history } = await db.from("whatsapp_messages")
    .select("role, content").eq("conversation_id", conversationId)
    .in("role", ["user", "assistant"]).order("created_at", { ascending: false }).limit(HISTORY_LIMIT);

  const turns: ChatTurn[] = ((history ?? []) as { role: string; content: string }[]).reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  while (turns.length > 0 && turns[0]!.role !== "user") turns.shift();

  const routing = routeRequest(text);
  const effectiveAgent = routing.agentId;

  const system = buildSystemPrompt(effectiveAgent, {
    rulesetSummary: summariseRuleset(active.ruleset),
    institutionContext: institutionContext + "\nKeep responses concise — this is a mobile chat interface.",
    delegatedBy: effectiveAgent !== "jarvis" ? "jarvis" : undefined,
  });

  let reply: string;
  try {
    const provider = getLlmProvider();
    let full = "";
    for await (const event of provider.streamChat({ system, messages: turns })) {
      if (event.type === "text") full += event.text;
    }
    reply = full.trim() || "I was unable to generate a response. Please try again.";
  } catch (err) {
    if (err instanceof ProviderUnavailableError) reply = "AI service is not configured.";
    else { log.error("whatsapp.llm_error", { err, agent: effectiveAgent }); reply = "Error processing your message. Please try again."; }
  }

  const cleanReply = reply.replace(/\[GENERATE_PDF\]/g, "").trim();

  await db.from("whatsapp_messages").insert({
    conversation_id: conversationId, institution_id: institutionId,
    role: "assistant", agent_id: effectiveAgent, content: cleanReply,
    metadata: { rulesetId: active.id, routingReason: routing.reason },
  });
  await db.from("whatsapp_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);

  try { await sendText(config, replyTo, cleanReply); } catch (err) {
    log.error("whatsapp.send_failed", { err, phone: phone.slice(-4) }); throw err;
  }

  log.info("whatsapp.handled", { phone: phone.slice(-4), agent: effectiveAgent, routing: routing.reason, replyLength: cleanReply.length });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function findContact(supabase: SupabaseClient<Database>, institutionId: string, phone: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data } = await db.from("whatsapp_contacts").select("id, display_name")
    .eq("institution_id", institutionId).eq("phone", phone).maybeSingle();
  if (!data) return null;
  const row = data as { id: string; display_name: string | null };
  return { id: row.id, displayName: row.display_name };
}

async function findActiveConversation(supabase: SupabaseClient<Database>, contactId: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data } = await db.from("whatsapp_conversations").select("id")
    .eq("contact_id", contactId).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}
