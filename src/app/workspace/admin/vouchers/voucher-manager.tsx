"use client";

import { useState } from "react";
import { type Voucher } from "@/lib/payment/vouchers";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/m3/button";

interface Props {
  initialVouchers: Voucher[];
}

const inputClass =
  "w-full h-10 rounded-[8px] border px-3 text-[14px] leading-[20px] bg-transparent outline-none transition-colors";

function inputStyle(focused: boolean): React.CSSProperties {
  return {
    borderColor: focused ? "var(--md-sys-color-primary)" : "var(--md-sys-color-outline)",
    color: "var(--md-sys-color-on-surface)",
  };
}

function labelStyle(): React.CSSProperties {
  return {
    color: "var(--md-sys-color-on-surface-variant)",
  };
}

function StatusBadge({ status }: { status: Voucher["status"] }) {
  const active = status === "active";
  return (
    <span
      className="inline-flex items-center gap-1 h-6 rounded-[6px] px-2 text-[11px] font-semibold uppercase tracking-[0.5px]"
      style={
        active
          ? {
              backgroundColor: "color-mix(in srgb, var(--md-score-excellent-container) 70%, transparent)",
              color: "var(--md-score-excellent-on)",
            }
          : {
              backgroundColor: "var(--md-sys-color-surface-container-highest)",
              color: "var(--md-sys-color-on-surface-variant)",
            }
      }
    >
      <Icon name={active ? "check_circle" : "block"} size={18} aria-hidden />
      {active ? "Active" : "Disabled"}
    </span>
  );
}

export function VoucherManager({ initialVouchers }: Props) {
  const [vouchers, setVouchers] = useState<Voucher[]>(initialVouchers);

  // Form state
  const [code, setCode] = useState("");
  const [tier, setTier] = useState<"basic" | "pro">("basic");
  const [duration, setDuration] = useState<string>("30");
  const [maxUses, setMaxUses] = useState<string>("50");
  const [label, setLabel] = useState("");

  // Focus state for input borders
  const [focused, setFocused] = useState<Record<string, boolean>>({});

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [togglingId, setTogglingId] = useState<string | null>(null);

  function focusProps(key: string) {
    return {
      onFocus: () => setFocused((f) => ({ ...f, [key]: true })),
      onBlur: () => setFocused((f) => ({ ...f, [key]: false })),
    };
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);

    const body = {
      code: code.trim() || undefined,
      tier,
      durationDays: duration === "null" ? null : Number(duration),
      maxUses: maxUses === "" ? null : Number(maxUses),
      label: label.trim(),
    };

    try {
      const res = await fetch("/api/admin/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const json = (await res.json()) as { voucher?: Voucher; error?: { message: string } };

      if (!res.ok || !json.voucher) {
        setCreateError(json.error?.message ?? "Failed to create voucher.");
        return;
      }

      setVouchers((v) => [json.voucher!, ...v]);
      setCode("");
      setLabel("");
      setMaxUses("50");
      setDuration("30");
      setTier("basic");
    } catch {
      setCreateError("Network error. Please try again.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggle(voucher: Voucher) {
    setTogglingId(voucher.id);
    const newStatus: Voucher["status"] = voucher.status === "active" ? "disabled" : "active";

    try {
      const res = await fetch(`/api/admin/vouchers/${voucher.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!res.ok) return;

      setVouchers((vs) =>
        vs.map((v) => (v.id === voucher.id ? { ...v, status: newStatus } : v)),
      );
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="grid gap-8">
      {/* Create form */}
      <section aria-labelledby="create-voucher-heading">
        <h2
          id="create-voucher-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Create Voucher
        </h2>
        <Card variant="outlined" className="p-6">
          <form onSubmit={handleCreate} className="grid gap-5">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {/* Code */}
              <div className="grid gap-1.5">
                <label
                  htmlFor="voucher-code"
                  className="text-[13px] font-medium"
                  style={labelStyle()}
                >
                  Code{" "}
                  <span className="font-normal opacity-70">(optional — auto-generated)</span>
                </label>
                <input
                  id="voucher-code"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. LAUNCH2025"
                  maxLength={32}
                  className={inputClass}
                  style={inputStyle(!!focused["code"])}
                  {...focusProps("code")}
                />
              </div>

              {/* Tier */}
              <div className="grid gap-1.5">
                <label
                  htmlFor="voucher-tier"
                  className="text-[13px] font-medium"
                  style={labelStyle()}
                >
                  Tier
                </label>
                <select
                  id="voucher-tier"
                  value={tier}
                  onChange={(e) => setTier(e.target.value as "basic" | "pro")}
                  className={inputClass}
                  style={inputStyle(!!focused["tier"])}
                  {...focusProps("tier")}
                >
                  <option value="basic">Basic</option>
                  <option value="pro">Pro</option>
                </select>
              </div>

              {/* Duration */}
              <div className="grid gap-1.5">
                <label
                  htmlFor="voucher-duration"
                  className="text-[13px] font-medium"
                  style={labelStyle()}
                >
                  Duration
                </label>
                <select
                  id="voucher-duration"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className={inputClass}
                  style={inputStyle(!!focused["duration"])}
                  {...focusProps("duration")}
                >
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                  <option value="365">365 days</option>
                  <option value="null">Unlimited</option>
                </select>
              </div>

              {/* Max Uses */}
              <div className="grid gap-1.5">
                <label
                  htmlFor="voucher-max-uses"
                  className="text-[13px] font-medium"
                  style={labelStyle()}
                >
                  Max Uses{" "}
                  <span className="font-normal opacity-70">(blank = unlimited)</span>
                </label>
                <input
                  id="voucher-max-uses"
                  type="number"
                  min={1}
                  value={maxUses}
                  onChange={(e) => setMaxUses(e.target.value)}
                  placeholder="e.g. 50"
                  className={inputClass}
                  style={inputStyle(!!focused["maxUses"])}
                  {...focusProps("maxUses")}
                />
              </div>

              {/* Label */}
              <div className="grid gap-1.5 sm:col-span-2">
                <label
                  htmlFor="voucher-label"
                  className="text-[13px] font-medium"
                  style={labelStyle()}
                >
                  Label
                </label>
                <input
                  id="voucher-label"
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Launch campaign — Dec 2025"
                  maxLength={120}
                  className={inputClass}
                  style={inputStyle(!!focused["label"])}
                  {...focusProps("label")}
                />
              </div>
            </div>

            {createError && (
              <p className="text-[13px]" style={{ color: "var(--md-sys-color-error)" }}>
                {createError}
              </p>
            )}

            <div>
              <Button type="submit" variant="filled" disabled={creating} icon="add">
                {creating ? "Creating…" : "Create Voucher"}
              </Button>
            </div>
          </form>
        </Card>
      </section>

      {/* Vouchers table */}
      <section aria-labelledby="vouchers-list-heading">
        <h2
          id="vouchers-list-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          All Vouchers
          <span
            className="ml-2 text-[16px] font-normal"
            style={{ color: "var(--md-sys-color-on-surface-variant)" }}
          >
            ({vouchers.length})
          </span>
        </h2>

        {vouchers.length === 0 ? (
          <Card variant="outlined" className="p-12 flex flex-col items-center gap-3 text-center">
            <Icon
              name="confirmation_number"
              size={48}
              className="text-[var(--md-sys-color-outline)]"
              aria-hidden
            />
            <p
              className="text-[16px]"
              style={{ color: "var(--md-sys-color-on-surface-variant)" }}
            >
              No vouchers yet. Create one above.
            </p>
          </Card>
        ) : (
          <div
            className="overflow-x-auto rounded-[12px] border"
            style={{ borderColor: "var(--md-sys-color-outline-variant)" }}
          >
            <table
              className="w-full text-[13px] leading-[20px]"
              aria-label="Voucher codes"
            >
              <thead>
                <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                  {["Code", "Tier", "Duration", "Uses", "Label", "Status", "Actions"].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="px-4 py-3 text-left font-medium whitespace-nowrap"
                      style={{ color: "var(--md-sys-color-on-surface-variant)" }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {vouchers.map((v) => (
                  <tr key={v.id} className="border-t hover-row">
                    {/* Code */}
                    <td className="px-4 py-3">
                      <span
                        className="font-mono text-[13px] font-medium tracking-wider"
                        style={{ color: "var(--md-sys-color-on-surface)" }}
                      >
                        {v.code}
                      </span>
                    </td>

                    {/* Tier */}
                    <td className="px-4 py-3">
                      <span
                        className="inline-flex h-6 items-center rounded-[6px] px-2 text-[11px] font-semibold uppercase tracking-[0.5px]"
                        style={
                          v.tier === "pro"
                            ? {
                                backgroundColor:
                                  "color-mix(in srgb, var(--md-score-excellent-container) 80%, transparent)",
                                color: "var(--md-score-excellent-on)",
                              }
                            : {
                                backgroundColor:
                                  "color-mix(in srgb, var(--md-sys-color-secondary-container) 80%, transparent)",
                                color: "var(--md-sys-color-on-secondary-container)",
                              }
                        }
                      >
                        {v.tier}
                      </span>
                    </td>

                    {/* Duration */}
                    <td
                      className="px-4 py-3 tabular-nums whitespace-nowrap"
                      style={{ color: "var(--md-sys-color-on-surface)" }}
                    >
                      {v.durationDays === null ? "Unlimited" : `${v.durationDays}d`}
                    </td>

                    {/* Uses */}
                    <td
                      className="px-4 py-3 tabular-nums whitespace-nowrap"
                      style={{ color: "var(--md-sys-color-on-surface)" }}
                    >
                      {v.usesCount}
                      {v.maxUses !== null && (
                        <span style={{ color: "var(--md-sys-color-on-surface-variant)" }}>
                          {" / "}
                          {v.maxUses}
                        </span>
                      )}
                    </td>

                    {/* Label */}
                    <td
                      className="px-4 py-3 max-w-[220px] truncate"
                      style={{ color: "var(--md-sys-color-on-surface-variant)" }}
                      title={v.label || undefined}
                    >
                      {v.label || "—"}
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={v.status} />
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Button
                        variant={v.status === "active" ? "outlined" : "tonal"}
                        size="small"
                        icon={v.status === "active" ? "block" : "check_circle"}
                        disabled={togglingId === v.id}
                        onClick={() => handleToggle(v)}
                      >
                        {togglingId === v.id
                          ? "…"
                          : v.status === "active"
                            ? "Disable"
                            : "Enable"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
