"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createWahaManager } from "@/lib/waha/manager";
import { createTenantConfig, getTenantConfig, updateTenantConfig } from "@/lib/tenant/config";
import { actionContext, forbidden, type ActionResult } from "./context";

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+\d{7,15}$/, "Enter a phone number with country code, e.g. +60123456789");

export type PairResult =
  | { ok: true; pairingCode: string }
  | { ok: false; error: string };

export async function pairWhatsApp(
  _prev: PairResult | null,
  formData: FormData,
): Promise<PairResult> {
  try {
    const { supabase, membership } = await actionContext("institution.manage");

    const rawPhone = formData.get("phone");
    const parsed = phoneSchema.safeParse(rawPhone);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid phone number." };
    }
    const phone = parsed.data;

    const manager = createWahaManager();
    if (!manager) {
      return {
        ok: false,
        error:
          "WhatsApp integration is not configured on this server. Set WAHA_API_URL and WAHA_API_KEY.",
      };
    }

    let config = await getTenantConfig(supabase, membership.institutionId);
    if (!config) {
      config = await createTenantConfig(supabase, membership.institutionId);
    }

    const sessionName = `tenant-${membership.institutionId.slice(0, 8)}`;

    let pairingCode: string;
    try {
      const result = await manager.createSession(sessionName, phone);
      pairingCode = result.pairingCode;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error from WAHA.";
      return { ok: false, error: `Could not create WhatsApp session: ${message}` };
    }

    await updateTenantConfig(supabase, membership.institutionId, {
      wahaSessionId: sessionName,
      wahaPhone: phone,
      wahaStatus: "pairing",
    });

    revalidatePath("/workspace/settings/whatsapp");

    return { ok: true, pairingCode };
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return { ok: false, error: (denied as { ok: false; error: string }).error };
    throw err;
  }
}

export async function disconnectWhatsApp(
  _prev: ActionResult | null,
): Promise<ActionResult> {
  try {
    const { supabase, membership } = await actionContext("institution.manage");

    const config = await getTenantConfig(supabase, membership.institutionId);
    if (!config?.wahaSessionId) {
      return { ok: false, error: "No active WhatsApp session found." };
    }

    const manager = createWahaManager();
    if (manager) {
      try {
        await manager.stopSession(config.wahaSessionId);
      } catch {
        // Best-effort: session may already be stopped
      }
      try {
        await manager.deleteSession(config.wahaSessionId);
      } catch {
        // Best-effort: session may already be deleted
      }
    }

    await updateTenantConfig(supabase, membership.institutionId, {
      wahaSessionId: null,
      wahaPhone: null,
      wahaStatus: "disconnected",
      wahaLastActive: null,
    });

    revalidatePath("/workspace/settings/whatsapp");

    return { ok: true, message: "WhatsApp disconnected." };
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return denied;
    throw err;
  }
}
