import "server-only";

import type { Metadata } from "next";
import { HardDrive } from "lucide-react";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createTenantConfig, getTenantConfig } from "@/lib/tenant/config";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DriveDisconnect } from "@/components/app/drive-disconnect";

export const metadata: Metadata = { title: "Google Drive settings" };

async function getOAuthUrl(institutionId: string): Promise<string | null> {
  try {
    const { getAuthUrl } = await import("@/lib/google/oauth");
    return getAuthUrl(institutionId);
  } catch {
    return null;
  }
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

  const authUrl = await getOAuthUrl(membership.institutionId);
  const isConnected = config.googleDriveConnected;

  return (
    <div className="grid gap-6">
      {params.success === "1" && (
        <Alert>
          <AlertTitle>Google Drive connected</AlertTitle>
          <AlertDescription>
            Your Google Drive has been connected. Generated documents will be delivered to the
            &ldquo;Coursefile.ai&rdquo; folder in your Drive.
          </AlertDescription>
        </Alert>
      )}

      {params.error && (
        <Alert variant="destructive">
          <AlertTitle>Connection failed</AlertTitle>
          <AlertDescription>
            Could not connect Google Drive: {decodeURIComponent(params.error)}. Please try again.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HardDrive className="size-4" aria-hidden />
            Google Drive integration
          </CardTitle>
          <CardDescription>
            Connect Google Drive to have generated documents delivered directly to a dedicated
            folder in your institution&apos;s Drive account.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className={[
                "inline-block size-2.5 rounded-full",
                isConnected ? "bg-green-500" : "bg-muted-foreground/40",
              ].join(" ")}
            />
            <span className="text-sm font-medium">
              {isConnected ? "Connected" : "Not connected"}
            </span>
            <span className="sr-only">
              Google Drive status: {isConnected ? "connected" : "not connected"}
            </span>
          </div>

          {isConnected && (
            <>
              <dl className="grid gap-1.5 text-sm">
                {config.googleDriveFolderId && (
                  <div className="flex gap-2">
                    <dt className="text-muted-foreground">Folder ID</dt>
                    <dd>
                      <code className="text-xs">{config.googleDriveFolderId}</code>
                    </dd>
                  </div>
                )}
              </dl>
              <DriveDisconnect />
            </>
          )}

          {!isConnected && authUrl && (
            <div className="grid gap-2">
              <p className="text-sm text-muted-foreground">
                Authorise COPPA.ai to create and write files in your Google Drive. A
                &ldquo;Coursefile.ai&rdquo; folder will be created automatically.
              </p>
              <div>
                <a href={authUrl} className={buttonVariants()}>
                  Connect Google Drive
                </a>
              </div>
            </div>
          )}

          {!isConnected && !authUrl && (
            <p className="text-sm text-muted-foreground">
              Google OAuth is not configured on this server. Set{" "}
              <code className="text-xs">GOOGLE_CLIENT_ID</code>,{" "}
              <code className="text-xs">GOOGLE_CLIENT_SECRET</code> and{" "}
              <code className="text-xs">GOOGLE_REDIRECT_URI</code> to enable Drive integration.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
