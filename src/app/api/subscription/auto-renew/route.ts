import "server-only";

import { NextResponse } from "next/server";
import { getCurrentUser, getActiveMembership, mfaPending } from "@/lib/auth/dal";
import { createRecurringBilling, PLAN_PRICES } from "@/lib/payment/hitpay";
import { getActiveSubscription, enableAutoRenew, isExpired } from "@/lib/payment/subscriptions";
import { jsonError } from "@/lib/http/errors";
import { publicEnv } from "@/lib/env";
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
  if (isExpired(sub)) return jsonError(400, "subscription_expired", "Subscription has expired.");

  // Check auto_renew isn't already enabled
  if (sub.autoRenew) return jsonError(409, "already_enabled", "Auto-renewal is already enabled.");

  // Get plan price
  const plan = PLAN_PRICES[sub.tier];
  if (!plan) return jsonError(400, "invalid_tier", "Unknown subscription tier.");

  const appUrl = publicEnv().NEXT_PUBLIC_APP_URL;
  const redirectUrl = `${appUrl}/workspace/settings/subscription?renewal=setup`;

  try {
    const result = await createRecurringBilling({
      amount: plan.amount,
      currency: "MYR",
      customerEmail: user.email ?? "",
      customerName: user.fullName ?? user.email ?? "Customer",
      name: `coursefile.ai ${sub.tier} Plan Auto-Renewal`,
      redirectUrl,
    });

    // Pre-link the recurring ID before the user completes tokenisation
    await enableAutoRenew(supabase, sub.id, result.id);

    return NextResponse.json({ tokenisationUrl: result.url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Payment service error";
    return jsonError(502, "payment_error", message);
  }
}
