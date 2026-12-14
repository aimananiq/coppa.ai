"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ACTIVE_INSTITUTION_COOKIE, listMemberships, requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/server";
import type { FormState } from "./auth";

const institutionSchema = z.object({
  name: z.string().trim().min(2, "Name is too short").max(200),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens")
    .min(2)
    .max(64),
});

export async function createInstitution(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = institutionSchema.safeParse({ name: formData.get("name"), slug: formData.get("slug") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_institution", { p_name: parsed.data.name, p_slug: parsed.data.slug });
  if (error) {
    return { error: error.code === "23505" ? "That identifier is already taken." : "Could not create institution." };
  }
  const institutionId = data as string;
  (await cookies()).set(ACTIVE_INSTITUTION_COOKIE, institutionId, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });

  // Redeem voucher code if provided during onboarding
  const voucherCode = (formData.get("voucher") as string | null)?.trim().toUpperCase();
  if (voucherCode) {
    try {
      const { findVoucherByCode, hasRedeemed, validateVoucher, recordRedemption, voucherPeriodEnd } = await import("@/lib/payment/vouchers");
      const { activateSubscription } = await import("@/lib/payment/subscriptions");
      const serviceClient = createServiceClient();
      const voucher = await findVoucherByCode(serviceClient, voucherCode);
      if (voucher) {
        const alreadyRedeemed = await hasRedeemed(serviceClient, voucher.id, institutionId);
        const validation = validateVoucher(voucher, alreadyRedeemed);
        if (validation.valid) {
          const sub = await activateSubscription(serviceClient, institutionId, voucher.tier);
          const periodEnd = voucherPeriodEnd(voucher.durationDays);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (serviceClient as any)
            .from("subscriptions")
            .update({ current_period_end: periodEnd.toISOString() })
            .eq("id", sub.id);
          await recordRedemption(serviceClient, {
            voucherId: voucher.id,
            institutionId,
            userId: user.id,
            subscriptionId: sub.id,
          });
        }
      }
    } catch {
      // Non-critical — institution is created, voucher can be redeemed later on subscription page
    }
  }

  redirect("/workspace");
}

export async function switchInstitution(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("institutionId"));
  const memberships = await listMemberships();
  if (!memberships.some((m) => m.institutionId === id)) throw new Error("Not a member of that institution");
  (await cookies()).set(ACTIVE_INSTITUTION_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });
  redirect("/workspace");
}
