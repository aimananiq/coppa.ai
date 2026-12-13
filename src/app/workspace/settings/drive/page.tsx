import "server-only";

import type { Metadata } from "next";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createTenantConfig, getTenantConfig } from "@/lib/tenant/config";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/m3/button";
import { StatusChip } from "@/components/m3/status-chip";
import { DriveDisconnect } from "@/components/app/drive-disconnect";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Google Drive settings" };

function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_REDIRECT_URI,
  );
}

export default async function DriveSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const membership = await requireMembership();
  const supabase = await createClient();
  const params = await searchParams;

  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  const oauthConfigured = isGoogleOAuthConfigured();
  const isConnected = config.googleDriveConnected;

  return (
    <div className="grid gap-6 max-w-2xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">Google Drive</h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Connect Google Drive to have generated documents delivered directly to a dedicated
          folder in your institution&apos;s Drive account.
        </p>
      </div>

      {params.success === "1" && (
        <Card variant="outlined" className="p-4 flex items-start gap-3" style={{ borderColor: "var(--md-score-excellent-container)", backgroundColor: "color-mix(in srgb, var(--md-score-excellent-container) 20%, transparent)" }}>
          <Icon name="check_circle" size={20} className="shrink-0 mt-0.5" />
          <div>
            <p className="text-[16px] font-medium" style={{ color: "var(--md-score-excellent-on)" }}>Google Drive connected</p>
            <p className="text-[14px]" style={{ color: "var(--md-score-excellent-on)" }}>
              Your Google Drive has been connected. Generated documents will be delivered to the
              &ldquo;Coursefile.ai&rdquo; folder in your Drive.
            </p>
          </div>
        </Card>
      )}

      {params.error && (
        <Card variant="outlined" className="p-4 flex items-start gap-3" style={{ borderColor: "var(--md-sys-color-error)", backgroundColor: "color-mix(in srgb, var(--md-sys-color-error-container) 20%, transparent)" }}>
          <Icon name="error" size={20} className="shrink-0 mt-0.5 text-[var(--md-sys-color-on-error-container)]" aria-hidden />
          <div>
            <p className="text-[16px] font-medium text-[var(--md-sys-color-on-error-container)]">Connection failed</p>
            <p className="text-[14px] text-[var(--md-sys-color-on-error-container)]">
              Could not connect Google Drive: {decodeURIComponent(params.error)}. Please try again.
            </p>
          </div>
        </Card>
      )}

      <Card variant="outlined" className="p-6 grid gap-4">
        <div className="flex items-center gap-2">
          <Icon name="storage" size={20} className="text-[var(--md-sys-color-on-surface-variant)]" aria-hidden />
          <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">Google Drive integration</h2>
        </div>

        <div className="flex items-center gap-3">
          {isConnected ? (
            <StatusChip variant="connected" />
          ) : (
            <StatusChip variant="not-configured" />
          )}
          <span className="sr-only">
            Google Drive status: {isConnected ? "connected" : "not connected"}
          </span>
        </div>

        {isConnected && (
          <>
            <dl className="grid gap-1.5">
              {config.googleDriveFolderId && (
                <div className="flex gap-2 text-[14px]">
                  <dt className="text-[var(--md-sys-color-on-surface-variant)]">Folder ID</dt>
                  <dd>
                    <code className="text-[12px] text-[var(--md-sys-color-on-surface)]">{config.googleDriveFolderId}</code>
                  </dd>
                </div>
              )}
            </dl>
            <DriveDisconnect />
          </>
        )}

        {!isConnected && oauthConfigured && (
          <div className="grid gap-2">
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
              Authorise coursefile.ai to create and write files in your Google Drive. A
              &ldquo;Coursefile.ai&rdquo; folder will be created automatically.
            </p>
            <div>
              <Button variant="filled" href="/api/google/connect">
                Connect Google Drive
              </Button>
            </div>
          </div>
        )}

        {!isConnected && !oauthConfigured && (
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
            Google OAuth is not configured on this server. Set{" "}
            <code className="text-[12px]">GOOGLE_CLIENT_ID</code>,{" "}
            <code className="text-[12px]">GOOGLE_CLIENT_SECRET</code> and{" "}
            <code className="text-[12px]">GOOGLE_REDIRECT_URI</code> to enable Drive integration.
          </p>
        )}
      </Card>
    </div>
  );
}
