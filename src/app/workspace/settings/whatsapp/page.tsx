import "server-only";

import type { Metadata } from "next";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createTenantConfig, getTenantConfig } from "@/lib/tenant/config";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { StatusChip } from "@/components/m3/status-chip";
import { WhatsAppPair } from "@/components/app/whatsapp-pair";
import { WhatsAppDisconnect } from "@/components/app/whatsapp-disconnect";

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
    <div className="grid gap-6 max-w-2xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">WhatsApp</h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Connect a WhatsApp number to let users submit Table 4 files via chat. coursefile.ai processes
          the file automatically and delivers generated documents to their Google Drive.
        </p>
      </div>

      <Card variant="outlined" className="p-6 grid gap-4">
        <div className="flex items-center gap-2">
          <Icon name="phone_android" size={20} className="text-[var(--md-sys-color-on-surface-variant)]" aria-hidden />
          <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">WhatsApp integration</h2>
        </div>

        <div className="flex items-center gap-3">
          {isConnected ? (
            <StatusChip variant="connected" />
          ) : isPairing ? (
            <StatusChip variant="processing" />
          ) : (
            <StatusChip variant="not-configured" />
          )}
          <span className="sr-only">
            WhatsApp status:{" "}
            {isConnected ? "connected" : isPairing ? "pairing in progress" : "disconnected"}
          </span>
        </div>

        {isConnected && config.wahaPhone && (
          <dl className="grid gap-1.5">
            <div className="flex gap-2 text-[14px]">
              <dt className="text-[var(--md-sys-color-on-surface-variant)]">Phone number</dt>
              <dd className="font-medium text-[var(--md-sys-color-on-surface)]">{config.wahaPhone}</dd>
            </div>
            {config.wahaLastActive && (
              <div className="flex gap-2 text-[14px]">
                <dt className="text-[var(--md-sys-color-on-surface-variant)]">Last active</dt>
                <dd className="text-[var(--md-sys-color-on-surface)]">
                  {new Date(config.wahaLastActive).toLocaleString("en-GB", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </dd>
              </div>
            )}
          </dl>
        )}

        {isPairing && (
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
            Enter the pairing code in WhatsApp on your phone. Once linked, the status above will
            update automatically.
          </p>
        )}

        {isConnected && <WhatsAppDisconnect />}

        {!isConnected && !isPairing && <WhatsAppPair />}

        {isPairing && (
          <div className="border-t border-[var(--md-sys-color-outline-variant)] pt-4">
            <WhatsAppDisconnect />
          </div>
        )}
      </Card>
    </div>
  );
}
