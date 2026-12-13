"use client";

import { useState } from "react";
import { Icon } from "@/components/m3/icon";

export interface TenantRowData {
  id: string;
  name: string;
  slug: string;
  tier: string;
  credits: number;
  monthlyCredits: number;
  purchasedCredits: number;
  members: number;
  generations: number;
  completed: number;
  failed: number;
  contacts: number;
  driveConnected: boolean;
  onboardingComplete: boolean;
  createdAt: string;
}

function TierBadge({ tier }: { tier: string }) {
  const styles: Record<string, { bg: string; text: string }> = {
    free: {
      bg: "var(--md-sys-color-surface-container-highest)",
      text: "var(--md-sys-color-on-surface-variant)",
    },
    basic: {
      bg: "color-mix(in srgb, var(--md-sys-color-secondary-container) 80%, transparent)",
      text: "var(--md-sys-color-on-secondary-container)",
    },
    pro: {
      bg: "color-mix(in srgb, var(--md-score-excellent-container) 80%, transparent)",
      text: "var(--md-score-excellent-on)",
    },
  };
  const s = styles[tier.toLowerCase()] ?? styles["free"]!;
  return (
    <span
      className="inline-flex h-6 items-center rounded-[6px] px-2 text-[11px] font-semibold uppercase tracking-[0.5px] whitespace-nowrap"
      style={{ backgroundColor: s.bg, color: s.text }}
    >
      {tier}
    </span>
  );
}

export function TenantTable({ tenants }: { tenants: TenantRowData[] }) {
  const [search, setSearch] = useState("");

  const filtered = tenants.filter(
    (t) =>
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.slug.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="grid gap-6">
      {/* Search input */}
      <div className="relative max-w-sm">
        <span
          className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--md-sys-color-on-surface-variant)]"
          aria-hidden="true"
        >
          <Icon name="search" size={20} />
        </span>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search institutions…"
          aria-label="Search institutions by name or slug"
          className="w-full h-11 rounded-[8px] border pl-10 pr-4 text-[14px] leading-[20px] bg-transparent outline-none transition-colors"
          style={{
            borderColor: "var(--md-sys-color-outline)",
            color: "var(--md-sys-color-on-surface)",
          }}
          onFocus={(e) =>
            (e.currentTarget.style.borderColor = "var(--md-sys-color-primary)")
          }
          onBlur={(e) =>
            (e.currentTarget.style.borderColor = "var(--md-sys-color-outline)")
          }
        />
      </div>

      {/* Results count */}
      <p
        className="text-[13px]"
        style={{ color: "var(--md-sys-color-on-surface-variant)" }}
        aria-live="polite"
      >
        {filtered.length === tenants.length
          ? `${tenants.length} institution${tenants.length !== 1 ? "s" : ""}`
          : `${filtered.length} of ${tenants.length} institutions`}
      </p>

      {filtered.length === 0 ? (
        <div
          className="rounded-[12px] border p-12 flex flex-col items-center gap-3 text-center"
          style={{ borderColor: "var(--md-sys-color-outline-variant)" }}
        >
          <Icon
            name="domain_disabled"
            size={48}
            className="text-[var(--md-sys-color-outline)]"
          />
          <p
            className="text-[16px]"
            style={{ color: "var(--md-sys-color-on-surface-variant)" }}
          >
            No institutions match your search.
          </p>
        </div>
      ) : (
        <div
          className="overflow-x-auto rounded-[12px] border"
          style={{ borderColor: "var(--md-sys-color-outline-variant)" }}
        >
          <table
            className="w-full text-[13px] leading-[20px]"
            aria-label="Tenant institutions"
          >
            <thead>
              <tr
                style={{
                  backgroundColor: "var(--md-sys-color-surface-container)",
                }}
              >
                {[
                  "Institution",
                  "Tier",
                  "Credits",
                  "Members",
                  "Generations",
                  "WhatsApp",
                  "Drive",
                  "Status",
                ].map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className="px-4 py-3 text-left font-medium whitespace-nowrap"
                    style={{
                      color: "var(--md-sys-color-on-surface-variant)",
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((t, idx) => {
                const inProgress = t.generations - t.completed - t.failed;
                return (
                  <tr
                    key={t.id}
                    className="border-t"
                    style={
                      idx % 2 !== 0
                        ? {
                            backgroundColor:
                              "var(--md-sys-color-surface-container-low)",
                          }
                        : undefined
                    }
                  >
                    {/* Institution */}
                    <td
                      className="px-4 py-3 font-medium whitespace-nowrap"
                      style={{ color: "var(--md-sys-color-on-surface)" }}
                    >
                      <div>{t.name}</div>
                      <div
                        className="text-[11px] font-normal"
                        style={{
                          color: "var(--md-sys-color-on-surface-variant)",
                        }}
                      >
                        {t.slug}
                      </div>
                    </td>

                    {/* Tier */}
                    <td className="px-4 py-3">
                      <TierBadge tier={t.tier} />
                    </td>

                    {/* Credits */}
                    <td
                      className="px-4 py-3 tabular-nums"
                      style={{ color: "var(--md-sys-color-on-surface)" }}
                    >
                      {t.credits}
                      {(t.monthlyCredits > 0 || t.purchasedCredits > 0) && (
                        <div
                          className="text-[11px]"
                          style={{
                            color: "var(--md-sys-color-on-surface-variant)",
                          }}
                        >
                          {t.monthlyCredits}mo + {t.purchasedCredits}pu
                        </div>
                      )}
                    </td>

                    {/* Members */}
                    <td
                      className="px-4 py-3 tabular-nums"
                      style={{ color: "var(--md-sys-color-on-surface)" }}
                    >
                      {t.members}
                    </td>

                    {/* Generations */}
                    <td
                      className="px-4 py-3 tabular-nums"
                      style={{ color: "var(--md-sys-color-on-surface)" }}
                    >
                      {t.generations}
                      {t.generations > 0 && (
                        <div
                          className="text-[11px]"
                          style={{
                            color: "var(--md-sys-color-on-surface-variant)",
                          }}
                        >
                          {t.completed > 0 && (
                            <span
                              style={{ color: "var(--md-score-excellent)" }}
                            >
                              {t.completed} ok
                            </span>
                          )}
                          {t.failed > 0 && (
                            <span
                              style={{
                                color: "var(--md-sys-color-error)",
                                marginLeft: t.completed > 0 ? "4px" : undefined,
                              }}
                            >
                              {t.failed} fail
                            </span>
                          )}
                          {inProgress > 0 && (
                            <span
                              style={{
                                color: "var(--md-sys-color-on-surface-variant)",
                                marginLeft:
                                  t.completed > 0 || t.failed > 0
                                    ? "4px"
                                    : undefined,
                              }}
                            >
                              {inProgress} running
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* WhatsApp */}
                    <td
                      className="px-4 py-3 tabular-nums"
                      style={{ color: "var(--md-sys-color-on-surface)" }}
                    >
                      {t.contacts > 0 ? (
                        <span className="inline-flex items-center gap-1">
                          <Icon
                            name="chat"
                            size={18}
                            className="text-[var(--md-sys-color-on-surface-variant)]"
                          />
                          {t.contacts}
                        </span>
                      ) : (
                        <span
                          style={{
                            color: "var(--md-sys-color-on-surface-variant)",
                          }}
                        >
                          0
                        </span>
                      )}
                    </td>

                    {/* Drive */}
                    <td className="px-4 py-3">
                      {t.driveConnected ? (
                        <span
                          className="inline-flex items-center gap-1 text-[12px] font-medium"
                          style={{ color: "var(--md-score-excellent)" }}
                        >
                          <Icon name="check_circle" size={18} />
                          Connected
                        </span>
                      ) : (
                        <span
                          className="text-[12px]"
                          style={{
                            color: "var(--md-sys-color-on-surface-variant)",
                          }}
                        >
                          —
                        </span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3">
                      {t.onboardingComplete ? (
                        <span
                          className="inline-flex h-6 items-center rounded-[6px] px-2 text-[11px] font-semibold uppercase tracking-[0.5px]"
                          style={{
                            backgroundColor:
                              "color-mix(in srgb, var(--md-score-excellent-container) 70%, transparent)",
                            color: "var(--md-score-excellent-on)",
                          }}
                        >
                          Active
                        </span>
                      ) : (
                        <span
                          className="inline-flex h-6 items-center rounded-[6px] px-2 text-[11px] font-semibold uppercase tracking-[0.5px]"
                          style={{
                            backgroundColor:
                              "color-mix(in srgb, var(--md-score-attention-container) 70%, transparent)",
                            color: "var(--md-score-attention-on)",
                          }}
                        >
                          Onboarding
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
