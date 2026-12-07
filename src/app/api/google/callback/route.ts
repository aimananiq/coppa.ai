import "server-only";

import { redirect } from "next/navigation";
import { exchangeCode } from "@/lib/google/oauth";
import { DriveManager } from "@/lib/google/drive";
import { createServiceClient } from "@/lib/supabase/server";
import { getTenantConfig, updateTenantConfig } from "@/lib/tenant/config";

export const dynamic = "force-dynamic";

/** GET /api/google/callback?code=...&state=<institutionId> */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const institutionId = url.searchParams.get("state");

  if (!code || !institutionId) {
    redirect("/workspace/settings/drive?error=invalid_callback");
  }

  try {
    // Verify the institution exists before touching anything
    const supabase = createServiceClient();
    const existing = await getTenantConfig(supabase, institutionId);
    if (!existing) {
      redirect("/workspace/settings/drive?error=institution_not_found");
    }

    // Exchange the authorisation code for tokens
    const tokens = await exchangeCode(code);

    // Create the shared Drive folder
    const drive = new DriveManager(
      tokens.refreshToken,
      tokens.accessToken,
      tokens.expiresAt,
    );
    const folder = await drive.createFolder("Coursefile.ai");

    // Persist tokens + folder to tenant config
    await updateTenantConfig(supabase, institutionId, {
      googleDriveToken: tokens.refreshToken,
      googleDriveFolderId: folder.id,
      googleDriveConnected: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown_error";
    redirect(
      `/workspace/settings/drive?error=${encodeURIComponent(message.slice(0, 200))}`,
    );
  }

  redirect("/workspace/settings/drive?success=1");
}
