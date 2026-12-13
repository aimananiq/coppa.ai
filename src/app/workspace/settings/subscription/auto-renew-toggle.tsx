"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/m3/button";

interface AutoRenewToggleProps {
  enabled: boolean;
  activeUntil: string | null;
}

export function AutoRenewToggle({ enabled, activeUntil }: AutoRenewToggleProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleEnable() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/subscription/auto-renew", { method: "POST" });
      const json = await res.json() as { tokenisationUrl?: string; error?: { message?: string } };
      if (!res.ok) {
        setError(json.error?.message ?? "Failed to enable auto-renewal.");
        return;
      }
      if (json.tokenisationUrl) {
        window.location.href = json.tokenisationUrl;
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDisable() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/subscription/cancel-renewal", { method: "POST" });
      const json = await res.json() as { error?: { message?: string } };
      if (!res.ok) {
        setError(json.error?.message ?? "Failed to disable auto-renewal.");
        return;
      }
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="rounded-[12px] border border-[var(--md-sys-color-outline-variant)] p-5 grid gap-3 hover-lift"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-0.5">
          <p className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">
            Auto-renewal
          </p>
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
            {enabled
              ? activeUntil
                ? `Renews automatically on ${new Date(activeUntil).toLocaleDateString()}.`
                : "Auto-renewal is enabled."
              : "Your subscription will not renew automatically."}
          </p>
        </div>

        {enabled ? (
          <Button
            variant="outlined"
            size="small"
            disabled={loading}
            onClick={handleDisable}
          >
            {loading ? "Disabling…" : "Disable"}
          </Button>
        ) : (
          <Button
            variant="tonal"
            size="small"
            disabled={loading}
            onClick={handleEnable}
          >
            {loading ? "Enabling…" : "Enable"}
          </Button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-[13px] text-[var(--md-sys-color-error)]">
          {error}
        </p>
      )}
    </div>
  );
}
