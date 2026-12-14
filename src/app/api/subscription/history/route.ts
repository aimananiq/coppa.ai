import "server-only";

import { NextResponse } from "next/server";
import { getCurrentUser, getActiveMembership, mfaPending } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { listPayments } from "@/lib/payment/payments";
import { listInvoices } from "@/lib/payment/invoices";
import { jsonError } from "@/lib/http/errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  const [isMfaPending, membership] = await Promise.all([mfaPending(), getActiveMembership()]);
  if (isMfaPending) return jsonError(401, "mfa_required", "Two-factor verification required.");
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  const url = new URL(request.url);
  const page = Number(url.searchParams.get("page") ?? "1");
  const limit = Math.min(Number(url.searchParams.get("limit") ?? "10"), 50);

  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [paymentsResult, invoicesResult]: any[] = await Promise.all([
    listPayments(supabase, membership.institutionId, { page, limit }),
    listInvoices(supabase, membership.institutionId, { page, limit }),
  ]);

  return NextResponse.json({
    payments: paymentsResult?.data ?? [],
    invoices: invoicesResult?.data ?? [],
    total: paymentsResult?.total ?? 0,
  });
}
