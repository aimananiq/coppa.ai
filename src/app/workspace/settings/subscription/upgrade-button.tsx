"use client";

import { useState } from "react";
import { Button } from "@/components/m3/button";

interface UpgradeButtonProps {
  tier: "basic" | "pro";
}

export function UpgradeButton({ tier }: UpgradeButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUpgrade() {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/subscription/upgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error?.message ?? `Upgrade failed (${res.status})`);
        return;
      }

      const { paymentUrl } = (await res.json()) as { paymentUrl: string };
      window.location.href = paymentUrl;
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-2">
      <Button
        variant="filled"
        icon="arrow_upward"
        onClick={handleUpgrade}
        disabled={loading}
      >
        {loading ? "Redirecting..." : "Upgrade"}
      </Button>
      {error && (
        <p className="text-[12px] text-[var(--md-sys-color-error)]">{error}</p>
      )}
    </div>
  );
}
