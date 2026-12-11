import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { serverEnv } from "@/lib/env";
import { jsonError } from "@/lib/http/errors";
import { log } from "@/lib/log";
import { getEvolutionConfig, parseWebhookPayload } from "@/lib/whatsapp/evolution";
import { handleWhatsAppMessage } from "@/lib/whatsapp/handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Verify HMAC signature from WAHA webhook. Backward compatible: skips if secret is not set. */
function verifyWebhookSignature(rawBody: string, request: Request, secret: string | undefined): boolean {
  if (!secret) return true; // No secret configured — skip verification
  // Check common signature headers (WAHA uses X-Hub-Signature-256, same as Meta webhooks)
  const signature = request.headers.get("x-hub-signature-256") ?? request.headers.get("x-webhook-hmac");
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  // Signature may be prefixed with "sha256="
  const provided = signature.replace(/^sha256=/, "");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(provided, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Institution resolution — phone lookup + auto-create
// ---------------------------------------------------------------------------

interface ResolvedInstitution {
  institutionId: string;
  isNewUser: boolean;
  claimToken?: string;
}

/** Generate a URL-safe slug from pushName + phone suffix. */
function generateSlug(pushName: string | null, phone: string): string {
  const base =
    (pushName ?? "user")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "user";
  const suffix = phone.slice(-6);
  return `${base}-${suffix}`;
}

/**
 * Look up the inbound phone across ALL institutions.
 * If found, return the existing institution. Otherwise auto-create one.
 */
async function resolveInstitution(
  supabase: SupabaseClient<Database>,
  phone: string,
  pushName: string | null,
): Promise<ResolvedInstitution> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  // Global phone lookup — no institution_id filter.
  const { data: existing } = await db
    .from("whatsapp_contacts")
    .select("institution_id")
    .eq("phone", phone)
    .limit(1)
    .maybeSingle();

  if (existing) {
    return { institutionId: existing.institution_id as string, isNewUser: false };
  }

  return autoCreateInstitution(supabase, phone, pushName);
}

/**
 * Auto-create a Free-tier institution for a new WhatsApp user.
 * Creates: institution, tenant_config, whatsapp_contact, claim token.
 */
async function autoCreateInstitution(
  supabase: SupabaseClient<Database>,
  phone: string,
  pushName: string | null,
): Promise<ResolvedInstitution> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  const displayName = pushName ?? "User";
  const institutionName = `${displayName}'s Institution`;
  const slug = generateSlug(pushName, phone);

  // 1. Create institution (created_by is NULL for WhatsApp auto-created rows).
  let institutionId: string;
  const { data: inst, error: instErr } = await db
    .from("institutions")
    .insert({ name: institutionName, slug, created_by: null })
    .select("id")
    .single();

  if (instErr || !inst) {
    // Slug collision — retry with random suffix.
    const retrySlug = `${slug}-${randomBytes(2).toString("hex")}`;
    const { data: inst2, error: instErr2 } = await db
      .from("institutions")
      .insert({ name: institutionName, slug: retrySlug, created_by: null })
      .select("id")
      .single();
    if (instErr2 || !inst2) {
      throw new Error(`Failed to auto-create institution: ${instErr2?.message ?? instErr?.message ?? "unknown"}`);
    }
    institutionId = (inst2 as { id: string }).id;
  } else {
    institutionId = (inst as { id: string }).id;
  }

  // 2. Create tenant_config with free tier and onboarding incomplete.
  const { createTenantConfig } = await import("@/lib/tenant/config");
  await createTenantConfig(supabase, institutionId, "free", false);

  // 3. Create whatsapp_contact.
  await db
    .from("whatsapp_contacts")
    .insert({ institution_id: institutionId, phone, display_name: pushName });

  // 4. Generate claim token (non-fatal if table doesn't exist yet).
  let claimToken: string | undefined;
  try {
    claimToken = randomBytes(24).toString("base64url");
    const { error: tokenErr } = await db
      .from("whatsapp_claim_tokens")
      .insert({ institution_id: institutionId, phone, token: claimToken });
    if (tokenErr) {
      log.warn("whatsapp.claim_token_failed", { err: tokenErr });
      claimToken = undefined;
    }
  } catch {
    claimToken = undefined;
  }

  log.info("whatsapp.auto_created_institution", {
    institutionId,
    phone: phone.slice(-4),
    pushName,
  });

  return { institutionId, isNewUser: true, claimToken };
}

// ---------------------------------------------------------------------------
// POST handler
// ---------------------------------------------------------------------------

export async function POST(request: Request) {
  const env = serverEnv();

  // WhatsApp integration must be configured.
  if (!env.WAHA_API_URL || !env.WAHA_API_KEY || !env.WAHA_SESSION) {
    return jsonError(503, "whatsapp_not_configured", "WhatsApp integration is not configured.");
  }

  // Read raw body for HMAC verification, then parse as JSON.
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return jsonError(400, "invalid_body", "Could not read request body.");
  }

  // HMAC verification (backward compatible — skips if WHATSAPP_WEBHOOK_SECRET is not set)
  if (!verifyWebhookSignature(rawBody, request, env.WHATSAPP_WEBHOOK_SECRET)) {
    log.warn("whatsapp.webhook_hmac_failed", { ip: request.headers.get("x-forwarded-for")?.slice(0, 45) });
    return jsonError(401, "invalid_signature", "Webhook signature verification failed.");
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonError(400, "invalid_json", "Invalid JSON body.");
  }

  // Log every webhook event for debugging.
  const root = body as Record<string, unknown>;
  const event = root.event ?? "unknown";
  const payload = root.payload as Record<string, unknown> | undefined;
  log.info("whatsapp.webhook_received", {
    event,
    fromMe: payload?.fromMe,
    from: String(payload?.from ?? "").slice(-15),
    messageId: String(payload?.id ?? "").slice(0, 10),
  });

  const message = parseWebhookPayload(body);
  if (!message) {
    log.info("whatsapp.webhook_filtered", { event, reason: "not actionable" });
    return new Response(null, { status: 200 });
  }

  const config = getEvolutionConfig();
  if (!config) {
    return jsonError(503, "waha_not_configured", "WAHA not configured.");
  }

  // Process inline (no worker needed). Service-role client bypasses RLS.
  const supabase = createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SECRET_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false } },
  );

  try {
    // Resolve institution: look up phone globally, auto-create if new.
    let resolved: ResolvedInstitution;
    try {
      resolved = await resolveInstitution(supabase, message.phone, message.pushName);
    } catch (err) {
      log.error("whatsapp.resolve_failed", { err, phone: message.phone.slice(-4) });
      // Fallback to legacy default institution if configured.
      if (env.WHATSAPP_DEFAULT_INSTITUTION_ID) {
        resolved = { institutionId: env.WHATSAPP_DEFAULT_INSTITUTION_ID, isNewUser: false };
      } else {
        throw err;
      }
    }

    await handleWhatsAppMessage(supabase, config, {
      phone: message.phone,
      remoteJid: message.remoteJid,
      text: message.text,
      pushName: message.pushName,
      messageId: message.messageId,
      institutionId: resolved.institutionId,
      appUrl: env.NEXT_PUBLIC_APP_URL,
      document: message.document,
      isNewUser: resolved.isNewUser,
      claimToken: resolved.claimToken ?? null,
    });
  } catch (err) {
    log.error("whatsapp.handle_failed", { err, phone: message.phone.slice(-4) });
    // Still return 200 so WAHA doesn't retry endlessly.
  }

  return new Response(null, { status: 200 });
}
