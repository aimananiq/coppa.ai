"use client";

import { useState } from "react";
import { Button } from "@/components/m3/button";
import { Icon } from "@/components/m3/icon";

export function RedeemVoucher() {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ tier: string; activeUntil: string } | null>(null);

  async function submit() {
    const trimmed = code.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/subscription/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: trimmed }),
      });
      const json = (await res.json()) as
        | { tier: string; activeUntil: string }
        | { error: { message: string } };
      if (!res.ok) {
        const msg =
          "error" in json && json.error?.message
            ? json.error.message
            : "Failed to redeem voucher.";
        setError(msg);
      } else {
        const result = json as { tier: string; activeUntil: string };
        setSuccess(result);
        setTimeout(() => window.location.reload(), 1500);
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section
      aria-labelledby="redeem-heading"
      className="rounded-[12px] border p-6 grid gap-4"
      style={{
        borderColor: "var(--md-sys-color-outline-variant)",
        backgroundColor: "var(--md-sys-color-surface-container-low)",
      }}
    >
      <div>
        <h2
          id="redeem-heading"
          className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Redeem Voucher
        </h2>
        <p className="mt-1 text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
          Enter your voucher code to activate a subscription or add credits.
        </p>
      </div>

      {success ? (
        <div
          className="flex items-center gap-3 rounded-[12px] px-4 py-3 text-[14px] font-medium"
          style={{
            backgroundColor: "color-mix(in srgb, var(--md-sys-color-primary-container) 40%, transparent)",
            color: "var(--md-sys-color-on-primary-container)",
          }}
          role="status"
        >
          <Icon name="check_circle" size={20} className="shrink-0" aria-hidden />
          <span>
            Voucher applied! Your <strong>{success.tier}</strong> plan is active until{" "}
            {new Date(success.activeUntil).toLocaleDateString(undefined, {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
            . Reloading…
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="flex-1 grid gap-1.5">
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === "Enter" && void submit()}
              maxLength={30}
              placeholder="e.g. DEMO2026"
              disabled={loading}
              aria-label="Voucher code"
              aria-describedby={error ? "redeem-error" : undefined}
              className="h-14 w-full rounded-[12px] border px-4 text-[16px] tracking-widest outline-none transition focus:ring-2"
              style={{
                borderColor: error
                  ? "var(--md-sys-color-error)"
                  : "var(--md-sys-color-outline)",
                backgroundColor: "var(--md-sys-color-surface-container-highest)",
                color: "var(--md-sys-color-on-surface)",
                // @ts-expect-error CSS custom property for focus ring
                "--tw-ring-color": "var(--md-sys-color-primary)",
              }}
            />
            {error && (
              <p
                id="redeem-error"
                role="alert"
                className="text-[13px]"
                style={{ color: "var(--md-sys-color-error)" }}
              >
                {error}
              </p>
            )}
          </div>
          <Button
            variant="tonal"
            icon="redeem"
            onClick={() => void submit()}
            disabled={loading || !code.trim()}
            aria-label="Apply voucher"
          >
            {loading ? "Applying…" : "Apply"}
          </Button>
        </div>
      )}
    </section>
  );
}
