import "server-only";

import { NextResponse } from "next/server";
import { validateHash, type WebhookPayload } from "@/lib/payment/toyyibpay";
import { createServiceClient } from "@/lib/supabase/server";
import { updateTenantConfig } from "@/lib/tenant/config";
import { log } from "@/lib/log";
import type { Tier } from "@/lib/tenant/types";

export const dynamic = "force-dynamic";

/**
 * ToyyibPay callback webhook.
 * Receives form-urlencoded POST with: refno, status, billcode, order_id, amount, hash.
 * status: 1 = success, 2 = pending, 3 = failed.
 */
export async function POST(request: Request) {
  let payload: WebhookPayload;
  try {
    const formData = await request.formData();
    payload = {
      refno: (formData.get("refno") as string) ?? "",
      status: (formData.get("status") as string) ?? "",
      billcode: (formData.get("billcode") as string) ?? "",
      order_id: (formData.get("order_id") as string) ?? "",
      amount: (formData.get("amount") as string) ?? "",
      transaction_time: (formData.get("transaction_time") as string) ?? undefined,
      msg: (formData.get("msg") as string) ?? undefined,
      hash: (formData.get("hash") as string) ?? undefined,
    };
  } catch {
    log.error("toyyibpay.webhook_parse_failed");
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  log.info("toyyibpay.webhook_received", {
    billcode: payload.billcode,
    status: payload.status,
    order_id: payload.order_id,
    refno: payload.refno,
  });

  // Validate hash
  const valid = await validateHash(payload);
  if (!valid) {
    log.warn("toyyibpay.webhook_invalid_hash", { billcode: payload.billcode });
    // Still return 200 to prevent retries — log the issue
    return NextResponse.json({ received: true, valid: false });
  }

  // Parse external reference: {institutionId}:{tier}:{timestamp}
  const parts = payload.order_id.split(":");
  if (parts.length < 3) {
    log.error("toyyibpay.webhook_bad_order_id", { order_id: payload.order_id });
    return NextResponse.json({ received: true, error: "bad_order_id" });
  }

  const [institutionId, tier] = parts as [string, string, ...string[]];

  if (tier !== "basic" && tier !== "pro") {
    log.error("toyyibpay.webhook_bad_tier", { tier, order_id: payload.order_id });
    return NextResponse.json({ received: true, error: "bad_tier" });
  }

  // Only process successful payments
  if (payload.status === "1") {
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
        entity_id: payload.billcode,
        details: {
          tier,
          amount: payload.amount,
          refno: payload.refno,
          billcode: payload.billcode,
          order_id: payload.order_id,
          transaction_time: payload.transaction_time ?? null,
        },
      });

      log.info("toyyibpay.upgrade_success", { institutionId, tier, billcode: payload.billcode });
    } catch (err) {
      log.error("toyyibpay.upgrade_failed", { err, institutionId, tier });
      // Return 500 so ToyyibPay retries
      return NextResponse.json({ error: "processing_failed" }, { status: 500 });
    }
  } else {
    log.info("toyyibpay.payment_not_success", {
      status: payload.status,
      billcode: payload.billcode,
    });
  }

  return NextResponse.json({ received: true, status: payload.status });
}
