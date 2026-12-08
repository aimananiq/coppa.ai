"use server";

import { revalidatePath } from "next/cache";
import { updateTenantConfig } from "@/lib/tenant/config";
import { actionContext, forbidden, type ActionResult } from "./context";

export async function disconnectDrive(): Promise<ActionResult> {
  try {
    const { supabase, membership } = await actionContext("institution.manage");

    await updateTenantConfig(supabase, membership.institutionId, {
      googleDriveToken: null,
      googleDriveFolderId: null,
      googleDriveConnected: false,
    });

    revalidatePath("/workspace/settings/drive");
    return { ok: true, message: "Google Drive disconnected." };
  } catch (err) {
    const f = forbidden(err);
    if (f) return f;
    const message = err instanceof Error ? err.message : "Failed to disconnect Google Drive.";
    return { ok: false, error: message };
  }
}
