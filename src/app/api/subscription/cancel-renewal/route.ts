import "server-only";

import { NextResponse } from "next/server";
import { getCurrentUser, getActiveMembership, mfaPending } from "@/lib/auth/dal";
import { cancelRecurring } from "@/lib/payment/hitpay";
import { getActiveSubscription, disableAutoRenew } from "@/lib/payment/subscriptions";
import { jsonError } from "@/lib/http/errors";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST() {
  // Auth
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  const [isMfaPending, membership] = await Promise.all([mfaPending(), getActiveMembership()]);
  if (isMfaPending) return jsonError(401, "mfa_required", "Two-factor verification required.");
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  const supabase = await createClient();

  // Fetch active subscription
  const sub = await getActiveSubscription(supabase, membership.institutionId);
  if (!sub) return jsonError(404, "no_subscription", "No active subscription found.");

  // Validate that auto-renew is currently enabled
  if (!sub.autoRenew) return jsonError(409, "not_enabled", "Auto-renewal is not enabled.");

  try {
    // Cancel the recurring billing plan at HitPay if an ID is recorded
    if (sub.hitpayRecurringId) {
      await cancelRecurring(sub.hitpayRecurringId);
    }

    // Disable auto-renew in DB
    await disableAutoRenew(supabase, sub.id);

    return NextResponse.json({ ok: true, activeUntil: sub.currentPeriodEnd });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Payment service error";
    return jsonError(502, "payment_error", message);
  }
}
