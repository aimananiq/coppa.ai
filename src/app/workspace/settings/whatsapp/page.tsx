import "server-only";

import type { Metadata } from "next";
import { Smartphone } from "lucide-react";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createTenantConfig, getTenantConfig } from "@/lib/tenant/config";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "WhatsApp settings" };

export default async function WhatsAppSettingsPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  const isConnected = config.wahaStatus === "connected";
  const isPairing = config.wahaStatus === "pairing";

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Smartphone className="size-4" aria-hidden />
            WhatsApp integration
          </CardTitle>
          <CardDescription>
            Connect a WhatsApp number to let users submit Table 4 files via chat. COPPA.ai processes
            the file automatically and delivers generated documents to their Google Drive.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className={[
                "inline-block size-2.5 rounded-full",
                isConnected
                  ? "bg-green-500"
                  : isPairing
                    ? "bg-yellow-500"
                    : "bg-muted-foreground/40",
              ].join(" ")}
            />
            <span className="text-sm font-medium">
              {isConnected
                ? "Connected"
                : isPairing
                  ? "Pairing in progress"
                  : "Disconnected"}
            </span>
            <span className="sr-only">
              WhatsApp status:{" "}
              {isConnected ? "connected" : isPairing ? "pairing in progress" : "disconnected"}
            </span>
          </div>

          {isConnected && config.wahaPhone && (
            <dl className="grid gap-1.5 text-sm">
              <div className="flex gap-2">
                <dt className="text-muted-foreground">Phone number</dt>
                <dd className="font-medium">{config.wahaPhone}</dd>
              </div>
              {config.wahaLastActive && (
                <div className="flex gap-2">
                  <dt className="text-muted-foreground">Last active</dt>
                  <dd>
                    {new Date(config.wahaLastActive).toLocaleString("en-GB", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </dd>
                </div>
              )}
            </dl>
          )}

          {!isConnected && !isPairing && (
            <p className="text-sm text-muted-foreground">
              To connect a WhatsApp number, start the WAHA session from your server and scan the QR
              code. Once paired, the status above will update automatically.
            </p>
          )}

          {isPairing && (
            <p className="text-sm text-muted-foreground">
              Scan the QR code displayed in your WAHA dashboard to complete pairing.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
