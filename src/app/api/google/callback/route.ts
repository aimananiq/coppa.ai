import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { exchangeCode, decodeOAuthState } from "@/lib/google/oauth";
import { DriveManager } from "@/lib/google/drive";
import { createServiceClient } from "@/lib/supabase/server";
import { getTenantConfig, updateTenantConfig } from "@/lib/tenant/config";

export const dynamic = "force-dynamic";

/** GET /api/google/callback?code=...&state=<nonce:institutionId> */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const stateParam = url.searchParams.get("state");

  if (!code || !stateParam) {
    redirect("/workspace/settings/drive?error=invalid_callback");
  }

  // Decode state and verify CSRF nonce
  const decoded = decodeOAuthState(stateParam);
  if (!decoded) {
    redirect("/workspace/settings/drive?error=invalid_state");
  }
  const { nonce, institutionId } = decoded;

  const jar = await cookies();
  const storedNonce = jar.get("google_oauth_state")?.value;
  // Clear the nonce cookie regardless of outcome
  jar.delete("google_oauth_state");

  if (!storedNonce) {
    console.error("Google Drive callback: CSRF cookie missing (google_oauth_state not found in request)");
    redirect("/workspace/settings/drive?error=csrf_cookie_missing");
  }
  if (storedNonce !== nonce) {
    console.error("Google Drive callback: CSRF nonce mismatch", { storedNonce: storedNonce.slice(0, 8), expectedNonce: nonce.slice(0, 8) });
    redirect("/workspace/settings/drive?error=csrf_mismatch");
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
    console.error("Google Drive callback failed:", err instanceof Error ? err.message : err);
    const msg = err instanceof Error ? encodeURIComponent(err.message) : "connection_failed";
    redirect(`/workspace/settings/drive?error=${msg}`);
  }

  redirect("/workspace/settings/drive?success=1");
}
