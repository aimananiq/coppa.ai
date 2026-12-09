import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getActiveMembership } from "@/lib/auth/dal";
import { createBill, PLAN_PRICES } from "@/lib/payment/toyyibpay";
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

  const membership = await getActiveMembership();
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
  const amount = PLAN_PRICES[tier];
  const appUrl = publicEnv().NEXT_PUBLIC_APP_URL;
  const externalRef = `${membership.institutionId}:${tier}:${Date.now()}`;

  try {
    const result = await createBill({
      billName: `coursefile.ai ${tier} Plan`,
      billDescription: `coursefile.ai ${tier} subscription upgrade`,
      billAmount: amount,
      billReturnUrl: `${appUrl}/workspace/settings/subscription?payment=complete`,
      billCallbackUrl: `${appUrl}/api/subscription/webhook`,
      billExternalReferenceNo: externalRef,
      billTo: user.fullName ?? user.email ?? "Customer",
      billEmail: user.email ?? "",
      billPaymentChannel: 2,
    });

    return NextResponse.json({ paymentUrl: result.paymentUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Payment service error";
    return jsonError(502, "payment_error", message);
  }
}
