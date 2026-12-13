import "server-only";
import { z } from "zod";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/server";
import { updateVoucherStatus, listRedemptions } from "@/lib/payment/vouchers";
import { jsonError, fromZod } from "@/lib/http/errors";

export const dynamic = "force-dynamic";

/** Platform admin emails — duplicated from admin layout. */
const PLATFORM_ADMINS = new Set([
  "emanbukhori@gmail.com",
  "em4nbukhori@gmail.com",
]);

const patchBodySchema = z.object({
  status: z.enum(["active", "disabled"]),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requireUser();
  if (!PLATFORM_ADMINS.has(user.email ?? "")) {
    return jsonError(403, "forbidden", "Platform admin access required.");
  }

  const { id } = await params;

  const parsed = patchBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fromZod(parsed.error);

  const supabase = createServiceClient();
  await updateVoucherStatus(supabase, id, parsed.data.status);

  return NextResponse.json({ ok: true });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requireUser();
  if (!PLATFORM_ADMINS.has(user.email ?? "")) {
    return jsonError(403, "forbidden", "Platform admin access required.");
  }

  const { id } = await params;

  const supabase = createServiceClient();
  const redemptions = await listRedemptions(supabase, id);

  return NextResponse.json({ redemptions });
}
