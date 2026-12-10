import "server-only";

import { NextResponse } from "next/server";
import { verifyWebhook } from "@/lib/payment/hitpay";
import { createServiceClient } from "@/lib/supabase/server";
import { updateTenantConfig } from "@/lib/tenant/config";
import { log } from "@/lib/log";
import type { Tier } from "@/lib/tenant/types";

export const dynamic = "force-dynamic";

/**
 * HitPay webhook handler.
 * Receives JSON POST for payment_request.completed events.
 * Signature verified with HMAC-SHA256 using HITPAY_SALT.
 */
export async function POST(request: Request) {
  // Read raw body for HMAC verification
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    log.error("hitpay.webhook_read_failed");
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  const signature = request.headers.get("Hitpay-Signature") ?? "";

  if (!signature) {
    log.warn("hitpay.webhook_missing_signature");
    return NextResponse.json({ error: "missing_signature" }, { status: 400 });
  }

  // Verify HMAC-SHA256 signature
  let valid: boolean;
  try {
    valid = verifyWebhook(rawBody, signature);
  } catch (err) {
    log.error("hitpay.webhook_verify_error", { err });
    return NextResponse.json({ error: "signature_check_failed" }, { status: 500 });
  }

  if (!valid) {
    log.warn("hitpay.webhook_invalid_signature");
    return NextResponse.json({ received: true, valid: false });
  }

  // Parse JSON body after verification
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    log.error("hitpay.webhook_parse_failed");
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const eventType = request.headers.get("Hitpay-Event-Type") ?? "";
  const referenceNumber = (payload["reference_number"] as string | undefined) ?? "";
  const status = (payload["status"] as string | undefined) ?? "";
  const paymentId = (payload["id"] as string | undefined) ?? "";
  const amount = (payload["amount"] as string | undefined) ?? "";

  log.info("hitpay.webhook_received", { eventType, referenceNumber, status, paymentId });

  // Parse reference number: {institutionId}:{tier}:{timestamp}
  const parts = referenceNumber.split(":");
  if (parts.length < 3) {
    log.error("hitpay.webhook_bad_reference", { referenceNumber });
    return NextResponse.json({ received: true, error: "bad_reference" });
  }

  const [institutionId, tier] = parts as [string, string, ...string[]];

  if (tier !== "basic" && tier !== "pro") {
    log.error("hitpay.webhook_bad_tier", { tier, referenceNumber });
    return NextResponse.json({ received: true, error: "bad_tier" });
  }

  // Only process completed payments
  if (status === "completed") {
    try {
      const supabase = createServiceClient();

      // Update tier
      await updateTenantConfig(supabase, institutionId!, { tier: tier as Tier });

      // Log payment in audit_logs
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any).from("audit_logs").insert({
        institution_id: institutionId,
        actor_id: institutionId, // system action — no user context in webhook
        action: "subscription.upgraded",
        entity_type: "subscription",
        entity_id: paymentId,
        details: {
          tier,
          amount,
          payment_id: paymentId,
          reference_number: referenceNumber,
          event_type: eventType,
        },
      });

      log.info("hitpay.upgrade_success", { institutionId, tier, paymentId });
    } catch (err) {
      log.error("hitpay.upgrade_failed", { err, institutionId, tier });
      // Return 500 so HitPay retries
      return NextResponse.json({ error: "processing_failed" }, { status: 500 });
    }
  } else {
    log.info("hitpay.payment_not_completed", { status, paymentId });
  }

  return NextResponse.json({ received: true, status });
}
