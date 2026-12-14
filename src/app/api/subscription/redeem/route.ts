import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getActiveMembership, mfaPending } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/server";
import {
  findVoucherByCode,
  hasRedeemed,
  validateVoucher,
  recordRedemption,
  voucherPeriodEnd,
} from "@/lib/payment/vouchers";
import { activateSubscription } from "@/lib/payment/subscriptions";
import { jsonError, fromZod } from "@/lib/http/errors";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";

const RedeemBody = z.object({
  code: z
    .string()
    .min(1)
    .transform((v) => v.trim().toUpperCase()),
});

export async function POST(request: Request) {
  // Auth checks
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  const [isMfaPending, membership] = await Promise.all([mfaPending(), getActiveMembership()]);
  if (isMfaPending) return jsonError(401, "mfa_required", "Two-factor verification required.");
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  // Parse body
  let body: z.infer<typeof RedeemBody>;
  try {
    const raw = await request.json();
    const parsed = RedeemBody.safeParse(raw);
    if (!parsed.success) return fromZod(parsed.error);
    body = parsed.data;
  } catch {
    return jsonError(400, "invalid_json", "Request body must be valid JSON.");
  }

  const supabase = createServiceClient();
  const { institutionId } = membership;

  // Look up voucher
  const voucher = await findVoucherByCode(supabase, body.code);
  if (!voucher) return jsonError(422, "voucher_invalid", "Voucher code not found.");

  // Check if this institution has already redeemed it
  const alreadyRedeemed = await hasRedeemed(supabase, voucher.id, institutionId);

  // Validate (status, expiry, usage cap, institution uniqueness)
  const validation = validateVoucher(voucher, alreadyRedeemed);
  if (!validation.valid) {
    const statusMap: Record<typeof validation.reason, number> = {
      voucher_invalid: 422,
      voucher_expired: 422,
      voucher_used: 422,
      already_redeemed: 409,
    };
    const messageMap: Record<typeof validation.reason, string> = {
      voucher_invalid: "This voucher is not valid.",
      voucher_expired: "This voucher has expired.",
      voucher_used: "This voucher has reached its usage limit.",
      already_redeemed: "Your institution has already redeemed this voucher.",
    };
    return jsonError(statusMap[validation.reason], validation.reason, messageMap[validation.reason]);
  }

  // Activate subscription (creates the row with a default 30-day period)
  const subscription = await activateSubscription(supabase, institutionId, voucher.tier);

  // Override current_period_end with the voucher's duration
  const activeUntil = voucherPeriodEnd(voucher.durationDays);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase as any)
    .from("subscriptions")
    .update({ current_period_end: activeUntil.toISOString() })
    .eq("id", subscription.id);

  // Record redemption and increment uses_count
  await recordRedemption(supabase, {
    voucherId: voucher.id,
    institutionId,
    userId: user.id,
    subscriptionId: subscription.id,
  });

  // Audit log
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase as any).from("audit_logs").insert({
    institution_id: institutionId,
    actor_id: user.id,
    action: "subscription.voucher_redeemed",
    entity_type: "subscription",
    entity_id: subscription.id,
    details: {
      voucher_id: voucher.id,
      voucher_code: voucher.code,
      tier: voucher.tier,
      duration_days: voucher.durationDays,
      active_until: activeUntil.toISOString(),
    },
  });

  log.info("voucher redeemed", {
    institutionId,
    userId: user.id,
    voucherId: voucher.id,
    tier: voucher.tier,
    activeUntil: activeUntil.toISOString(),
  });

  return NextResponse.json({
    ok: true,
    tier: voucher.tier,
    activeUntil: activeUntil.toISOString(),
  });
}
