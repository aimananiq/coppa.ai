import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { buildSystemPrompt, type AgentId } from "@/lib/agents/registry";
import { routeRequest } from "@/lib/agents/router";
import { summariseRuleset } from "@/lib/academic/ruleset";
import { loadActiveRuleset } from "@/lib/academic/active-ruleset";
import { retrieveSources } from "@/lib/knowledge/retrieve.server";
import { getLlmProvider, ProviderUnavailableError, type ChatTurn } from "@/lib/ai";
import { randomUUID } from "node:crypto";
import { downloadMedia, sendText, markAsRead, type DocumentInfo, type EvolutionConfig } from "./evolution";
import { generateDocxFromTemplate, convertDocxToPdf, getJsonPromptForDocType, parseLlmJson, flattenForTemplate } from "./docx-generator";
import { getFewShotForDocType } from "./few-shot";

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
      }
    } catch (err) {
      log.error("whatsapp.document_extract_failed", { err, phone: phone.slice(-4) });
      await sendText(config, replyTo, "Could not read the document. Please send a valid PDF or DOCX."); return;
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
  // 7. DOCUMENT UPLOAD → Generate all 8 DOCX outputs using templates
  // =========================================================================
  if (documentText && input.document) {
    try {
      const docContent = documentText.slice(0, 25000);

      // Quick check: does the document have enough data to generate outputs?
      const hasClOs = /CLO\s*1|HPK\s*1|HPP\s*1/i.test(docContent);
      const hasTopics = /week\s*1|minggu\s*1|1\.0\s|topic/i.test(docContent) || docContent.split("\n").length > 20;
      const hasCourseInfo = /course\s*(name|code|title)|kod\s*kursus|nama\s*kursus/i.test(docContent);

      if (!hasClOs && !hasTopics) {
        await sendText(config, replyTo,
          "I can see your document but it seems to be missing some key information.\n\n" +
          "For the best results, please upload a Table 4 that includes:\n" +
          "- Course name and code\n" +
          "- Course Learning Outcomes (CLOs)\n" +
          "- Weekly topics\n" +
          "- Assessment structure\n\n" +
          "Could you upload a more complete Table 4, or provide the missing details in a message?");
        return;
      }

      await sendText(config, replyTo, "Document received. Generating all 7 coursefile outputs. This may take a few minutes.");
      const appUrl = input.appUrl;
      const date = new Date().toISOString().slice(0, 10);

      const docTypes: { agentId: AgentId; label: string; template: string; docType: string }[] = [
        { agentId: "jebat", label: "1. Table 4 (Improvement)", template: "table4-review-template.docx", docType: "table4" },
        { agentId: "kasturi", label: "2. Textbook / E-Book", template: "textbook-template.docx", docType: "textbook" },
        { agentId: "kasturi", label: "3. Lesson Plan & Course Outline", template: "lesson-plan-template.docx", docType: "lesson_plan" },
        // Teaching Notes disabled per instruction — template and code preserved, just not triggered.
        // { agentId: "kasturi", label: "4. Teaching Notes", template: "teaching-notes-template.docx", docType: "teaching_notes" },
        { agentId: "lekir", label: "4. JSU, CLO-PLO Analysis", template: "jsu-cloplo-template.docx", docType: "jsu" },
        { agentId: "bendahara", label: "5. Course Assessment Plan", template: "cap-template.docx", docType: "cap" },
        { agentId: "lekiu", label: "6. Teaching Activities", template: "teaching-activities-template.docx", docType: "teaching_activities" },
        { agentId: "tuah", label: "7. CQI Report", template: "cqi-template.docx", docType: "cqi" },
      ];

      let provider;
      try { provider = getLlmProvider(); } catch (err) {
        log.error("whatsapp.provider_unavailable", { err });
        await sendText(config, replyTo, "AI service is not configured."); return;
      }

      const { join } = await import("node:path");
      const { existsSync } = await import("node:fs");
      // Templates dir is copied into Docker image at this path.
      const templateDir = join(process.cwd(), "src/lib/whatsapp/templates");
      log.info("whatsapp.template_dir", { templateDir, exists: existsSync(templateDir) });
      const links: string[] = [];

      for (const task of docTypes) {
        try {
          await sendText(config, replyTo, `Generating: ${task.label}...`);
          log.info("whatsapp.agent_start", { agent: task.agentId, label: task.label });

          // Build system prompt — tell agent to output JSON only, no TO VERIFY tags.
          const sys = buildSystemPrompt(task.agentId, {
            rulesetSummary: summariseRuleset(active.ruleset),
            institutionContext: institutionContext + "\nOutput ONLY valid JSON. No markdown, no explanation, no code blocks. Do NOT use [TO VERIFY] tags — fill every field with actual data from the document or a reasonable inference. Never leave any field empty or with placeholder text.",
          });

          const jsonPrompt = getJsonPromptForDocType(task.docType);
          const fewShot = getFewShotForDocType(task.docType);
          const fullPrompt = `Based on this Table 4 document, generate structured data.\n\nDOCUMENT:\n${docContent}${fewShot}\n\n${jsonPrompt}`;

          let result = "";
          for await (const event of provider.streamChat({ system: sys, messages: [{ role: "user", content: fullPrompt }] })) {
            if (event.type === "text") result += event.text;
          }
          log.info("whatsapp.agent_done", { agent: task.agentId, label: task.label, len: result.length });

          // Parse JSON.
          const jsonData = parseLlmJson(result);
          if (!jsonData) {
            log.error("whatsapp.json_parse_failed", { agent: task.agentId, raw: result.slice(0, 300) });
            links.push(`${task.label}: (JSON parse failed)`); continue;
          }

          // Flatten nested JSON into flat keys for template placeholders.
          const flatData = flattenForTemplate(jsonData);
          log.info("whatsapp.template_data", { agent: task.agentId, keys: Object.keys(flatData).length });

          // Generate and embed chart images for CQI and JSU documents.
          const chartImages: Record<string, Buffer> = {};
          if (task.docType === "cqi" || task.docType === "jsu") {
            const { buildChartUrl, downloadChartImage } = await import("./charts");

            if (task.docType === "cqi") {
              // CLO Attainment chart
              const cloLabels: string[] = [];
              const cloData: number[] = [];
              for (let i = 1; i <= 4; i++) {
                const label = flatData[`att_clo${i}_id`] ?? `CLO${i}`;
                const val = parseFloat(flatData[`att_clo${i}_attainment`] ?? "0");
                if (label && val) { cloLabels.push(String(label)); cloData.push(val); }
              }
              if (cloData.length > 0) {
                try {
                  const url = buildChartUrl("bar", { labels: cloLabels, data: cloData, title: "CLO Attainment (%)", benchmark: 65 });
                  chartImages["chart_clo_attainment"] = await downloadChartImage(url);
                } catch (err) {
                  log.warn("whatsapp.chart_download_failed", { chart: "clo_attainment", err });
                }
              }

              // CLO Distribution chart
              const distLabels: string[] = [];
              const distData: number[] = [];
              for (let i = 1; i <= 4; i++) {
                const label = flatData[`cqi_clo${i}_id`] ?? `CLO${i}`;
                const val = parseFloat(flatData[`cqi_clo${i}_coverage`] ?? "0");
                if (label && val) { distLabels.push(String(label)); distData.push(val); }
              }
              if (distData.length > 0) {
                try {
                  const url = buildChartUrl("horizontalBar", { labels: distLabels, data: distData, title: "CLO Weighted-Mark Distribution" });
                  chartImages["chart_clo_distribution"] = await downloadChartImage(url);
                } catch (err) {
                  log.warn("whatsapp.chart_download_failed", { chart: "clo_distribution", err });
                }
              }
            }
          }

          // Fill DOCX template.
          let docxBuffer: Buffer;
          try {
            if (Object.keys(chartImages).length > 0) {
              const { generateDocxWithImages } = await import("./docx-generator");
              docxBuffer = await generateDocxWithImages(join(templateDir, task.template), flatData, chartImages);
            } else {
              docxBuffer = await generateDocxFromTemplate(join(templateDir, task.template), flatData);
            }
          } catch (templateErr) {
            log.error("whatsapp.template_fill_failed", { err: templateErr, agent: task.agentId });
            links.push(`${task.label}: (template error)`); continue;
          }

          // Convert DOCX to PDF, fallback to DOCX if LibreOffice unavailable.
          const pdfBuffer = await convertDocxToPdf(docxBuffer);
          const fileId = randomUUID().replace(/-/g, "").slice(0, 16);
          const safeLabel = task.label.replace(/[^a-zA-Z0-9 ]/g, "").replace(/\s+/g, "_");
          const isPdf = pdfBuffer !== null;
          const fileName = `${safeLabel}_${date}.${isPdf ? "pdf" : "docx"}`;
          const fileData = isPdf ? pdfBuffer : docxBuffer;
          const contentType = isPdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

          const { error: insertErr } = await supabase.from("generated_files" as never).insert({
            id: fileId, institution_id: institutionId, file_name: fileName,
            content_type: contentType, data: fileData.toString("base64"),
          } as never);

          if (insertErr) {
            log.error("whatsapp.file_insert_failed", { err: insertErr, fileId });
            links.push(`${task.label}: (save failed)`);
          } else {
            const viewParam = isPdf ? "?inline=1" : "";
            links.push(`${task.label}:\n${appUrl}/api/files/${fileId}${viewParam}`);
            log.info("whatsapp.file_stored", { fileId, fileName });
          }

          await db.from("whatsapp_messages").insert({
            conversation_id: conversationId, institution_id: institutionId,
            role: "assistant", agent_id: task.agentId, content: JSON.stringify(jsonData).slice(0, 5000),
            metadata: { fileId, fileName, rulesetId: active.id },
          });
        } catch (err) {
          log.error("whatsapp.agent_task_failed", { err, agent: task.agentId, label: task.label });
          links.push(`${task.label}: (generation failed)`);
        }
      }

      await sendText(config, replyTo,
        `COURSEFILE.AI - COMPLETE OUTPUT\nDocument: ${input.document.fileName ?? "uploaded file"}\nDate: ${date}\n\n` +
        links.join("\n\n") + `\n\nAll documents generated as DOCX following IUC/MQA standards.`);

      await db.from("whatsapp_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
      log.info("whatsapp.full_generation_complete", { phone: phone.slice(-4), outputs: links.length });
      return;
    } catch (err) {
      log.error("whatsapp.document_generation_crashed", { err });
      try {
        await sendText(config, replyTo, `Generation error: ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}\n\nPlease try again.`);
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
