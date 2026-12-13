import "server-only";
import { z } from "zod";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/server";
import { listVouchers, createVoucher, generateCode } from "@/lib/payment/vouchers";
import { jsonError, fromZod } from "@/lib/http/errors";

export const dynamic = "force-dynamic";

/** Platform admin emails — duplicated from admin layout. */
const PLATFORM_ADMINS = new Set([
  "emanbukhori@gmail.com",
  "em4nbukhori@gmail.com",
]);

const createBodySchema = z.object({
  code: z.string().trim().min(1).optional(),
  tier: z.enum(["basic", "pro"]),
  durationDays: z.number().int().positive().nullable(),
  maxUses: z.number().int().positive().nullable(),
  label: z.string().trim().min(1),
  validUntil: z.string().nullable(),
});

export async function GET() {
  const user = await requireUser();
  if (!PLATFORM_ADMINS.has(user.email ?? "")) {
    return jsonError(403, "forbidden", "Platform admin access required.");
  }

  const supabase = createServiceClient();
  const vouchers = await listVouchers(supabase);
  return NextResponse.json({ vouchers });
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (!PLATFORM_ADMINS.has(user.email ?? "")) {
    return jsonError(403, "forbidden", "Platform admin access required.");
  }

  const parsed = createBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fromZod(parsed.error);

  const { code, tier, durationDays, maxUses, label, validUntil } = parsed.data;

  const supabase = createServiceClient();
  const voucher = await createVoucher(supabase, {
    code: code ?? generateCode(),
    tier,
    durationDays,
    maxUses,
    label,
    status: "active",
    validUntil,
    createdBy: user.id,
  });

  return NextResponse.json({ voucher }, { status: 201 });
}
