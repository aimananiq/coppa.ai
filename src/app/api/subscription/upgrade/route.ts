import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getActiveMembership, mfaPending } from "@/lib/auth/dal";
import { createPaymentRequest, PLAN_PRICES } from "@/lib/payment/hitpay";
import { buildReference } from "@/lib/payment/payments";
import { jsonError, fromZod } from "@/lib/http/errors";
import { publicEnv } from "@/lib/env";
import type { Tier } from "@/lib/tenant/types";

export const dynamic = "force-dynamic";

const UpgradeBody = z.object({
  tier: z.enum(["basic", "pro"]),
});

export async function POST(request: Request) {
  // Auth
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  const [isMfaPending, membership] = await Promise.all([mfaPending(), getActiveMembership()]);
  if (isMfaPending) return jsonError(401, "mfa_required", "Two-factor verification required.");
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  // Parse body
  let body: z.infer<typeof UpgradeBody>;
  try {
    const raw = await request.json();
    const parsed = UpgradeBody.safeParse(raw);
    if (!parsed.success) return fromZod(parsed.error);
    body = parsed.data;
  } catch {
    return jsonError(400, "invalid_json", "Request body must be valid JSON.");
  }

  const tier = body.tier as Exclude<Tier, "free">;
  const plan = PLAN_PRICES[tier];
  if (!plan) return jsonError(400, "invalid_tier", "Unknown subscription tier.");

  const appUrl = publicEnv().NEXT_PUBLIC_APP_URL;
  const referenceNumber = buildReference(membership.institutionId, tier, "web");

  try {
    const data = await createPaymentRequest({
      amount: plan.amount,
      currency: "MYR",
      email: user.email ?? "",
      name: user.fullName ?? user.email ?? "Customer",
      purpose: `coursefile.ai ${tier} Plan Subscription`,
      referenceNumber,
      redirectUrl: `${appUrl}/workspace/settings/subscription?payment=complete`,
    });

    return NextResponse.json({ paymentUrl: data.url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Payment service error";
    return jsonError(502, "payment_error", message);
  }
}
