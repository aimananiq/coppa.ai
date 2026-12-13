import "server-only";

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Finance — Admin" };

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function txTypeColor(type: string): string {
  if (type.startsWith("grant_")) return "var(--md-score-excellent)";
  if (type === "release") return "var(--md-sys-color-tertiary)";
  if (type === "reserve" || type === "confirm") return "var(--md-sys-color-error)";
  return "var(--md-sys-color-on-surface)";
}

function txTypeBg(type: string): string {
  if (type.startsWith("grant_")) return "color-mix(in srgb, var(--md-score-excellent-container) 60%, transparent)";
  if (type === "release") return "color-mix(in srgb, var(--md-sys-color-tertiary-container) 60%, transparent)";
  if (type === "reserve" || type === "confirm") return "color-mix(in srgb, var(--md-sys-color-error-container) 60%, transparent)";
  return "var(--md-sys-color-surface-container)";
}

function paymentStatusColor(status: string): string {
  if (status === "completed" || status === "paid") return "var(--md-score-excellent)";
  if (status === "failed" || status === "refunded") return "var(--md-sys-color-error)";
  return "var(--md-sys-color-on-surface-variant)";
}

export default async function FinancePage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createServiceClient() as any;

  const [
    { data: costRows },
    { data: purchases },
    { data: payments },
    { data: balances },
    { data: institutions },
  ] = await Promise.all([
    db
      .from("generation_events")
      .select("institution_id, cost_myr, total_tokens, status, started_at") as Promise<{
      data: Array<{ institution_id: string; cost_myr: number | null; total_tokens: number | null; status: string; started_at: string }> | null;
    }>,
    db
      .from("credit_transactions")
      .select("institution_id, type, amount, credit_source, created_at, description")
      .in("type", ["grant_purchase", "grant_monthly", "grant_free"])
      .order("created_at", { ascending: false })
      .limit(50) as Promise<{
      data: Array<{ institution_id: string; type: string; amount: number; credit_source: string | null; created_at: string; description: string | null }> | null;
    }>,
    db
      .from("payments")
      .select("id, institution_id, amount, currency, status, payment_method, reference_number, paid_at")
      .order("paid_at", { ascending: false })
      .limit(50) as Promise<{
      data: Array<{ id: string; institution_id: string; amount: number; currency: string | null; status: string; payment_method: string | null; reference_number: string | null; paid_at: string | null }> | null;
    }>,
    db
      .from("credit_balances")
      .select("institution_id, monthly_credits, purchased_credits") as Promise<{
      data: Array<{ institution_id: string; monthly_credits: number; purchased_credits: number }> | null;
    }>,
    db
      .from("institutions")
      .select("id, name") as Promise<{ data: Array<{ id: string; name: string }> | null }>,
  ]);

  const instMap = new Map((institutions ?? []).map((i) => [i.id, i.name]));

  const totalAiCost = (costRows ?? []).reduce((s, r) => s + (r.cost_myr ?? 0), 0);
  const totalTokens = (costRows ?? []).reduce((s, r) => s + (r.total_tokens ?? 0), 0);
  const totalCredits = (balances ?? []).reduce((s, b) => s + b.monthly_credits + b.purchased_credits, 0);
  const paymentsReceived = (payments ?? [])
    .filter((p) => p.status === "completed" || p.status === "paid")
    .reduce((s, p) => s + (p.amount ?? 0), 0);

  function fmtTokens(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
  }

  return (
    <div className="grid gap-8 max-w-6xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          Finance Overview
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Revenue, AI costs, credit transactions and payment history.
        </p>
      </div>

      {/* Section A: Revenue & Cost Summary */}
      <section aria-labelledby="finance-summary-heading">
        <h2
          id="finance-summary-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Revenue &amp; Cost Summary
        </h2>
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-4">
          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Total AI Cost
            </p>
            <p className="text-[28px] leading-[36px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              RM {totalAiCost.toFixed(2)}
            </p>
          </Card>

          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Total Tokens Used
            </p>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              {fmtTokens(totalTokens)}
            </p>
          </Card>

          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Credits Outstanding
            </p>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              {totalCredits}
            </p>
          </Card>

          <Card
            variant="filled"
            className="p-5 grid gap-1"
            style={
              paymentsReceived > 0
                ? { backgroundColor: "color-mix(in srgb, var(--md-score-excellent-container) 60%, transparent)" }
                : undefined
            }
          >
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Payments Received
            </p>
            <p
              className="text-[28px] leading-[36px] tabular-nums font-normal"
              style={{ color: paymentsReceived > 0 ? "var(--md-score-excellent)" : "var(--md-sys-color-on-surface)" }}
            >
              RM {paymentsReceived.toFixed(2)}
            </p>
          </Card>
        </div>
      </section>

      {/* Section B: Credit Transactions */}
      <section aria-labelledby="credit-tx-heading">
        <h2
          id="credit-tx-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Credit Transactions
        </h2>
        {purchases && purchases.length > 0 ? (
          <div
            className="overflow-x-auto rounded-[12px] border"
            style={{ borderColor: "var(--md-sys-color-outline-variant)" }}
          >
            <table
              className="w-full text-[13px] leading-[20px]"
              aria-label="Credit transactions"
            >
              <thead>
                <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                  {["Date", "Institution", "Type", "Amount", "Description"].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {purchases.map((tx, idx) => (
                  <tr
                    key={`${tx.institution_id}-${tx.created_at}-${idx}`}
                    style={
                      idx % 2 === 0
                        ? { borderColor: "var(--md-sys-color-outline-variant)" }
                        : { backgroundColor: "var(--md-sys-color-surface-container-low)", borderColor: "var(--md-sys-color-outline-variant)" }
                    }
                    className="border-t"
                  >
                    <td className="px-4 py-3 whitespace-nowrap text-[var(--md-sys-color-on-surface-variant)]">
                      {formatDate(tx.created_at)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                      {instMap.get(tx.institution_id) ?? tx.institution_id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className="inline-block px-2 py-0.5 rounded-full text-[11px] font-medium"
                        style={{
                          backgroundColor: txTypeBg(tx.type),
                          color: txTypeColor(tx.type),
                        }}
                      >
                        {tx.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap font-medium text-[var(--md-sys-color-on-surface)]">
                      +{tx.amount}
                    </td>
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] max-w-[240px] truncate">
                      {tx.description ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Card variant="outlined" className="p-8 flex flex-col items-center gap-3 text-center">
            <Icon name="receipt_long" size={48} className="text-[var(--md-sys-color-outline)]" aria-hidden />
            <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">
              No credit transactions recorded yet.
            </p>
          </Card>
        )}
      </section>

      {/* Section C: Payment History */}
      <section aria-labelledby="payment-history-heading">
        <h2
          id="payment-history-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Payment History
        </h2>
        {payments && payments.length > 0 ? (
          <div
            className="overflow-x-auto rounded-[12px] border"
            style={{ borderColor: "var(--md-sys-color-outline-variant)" }}
          >
            <table
              className="w-full text-[13px] leading-[20px]"
              aria-label="Payment history"
            >
              <thead>
                <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                  {["Date", "Institution", "Amount", "Method", "Status", "Reference"].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {payments.map((pmt, idx) => (
                  <tr
                    key={pmt.id}
                    style={
                      idx % 2 === 0
                        ? undefined
                        : { backgroundColor: "var(--md-sys-color-surface-container-low)" }
                    }
                    className="border-t"
                  >
                    <td className="px-4 py-3 whitespace-nowrap text-[var(--md-sys-color-on-surface-variant)]">
                      {formatDate(pmt.paid_at)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                      {instMap.get(pmt.institution_id) ?? pmt.institution_id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap font-medium text-[var(--md-sys-color-on-surface)]">
                      {pmt.currency ?? "MYR"} {(pmt.amount ?? 0).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] capitalize whitespace-nowrap">
                      {pmt.payment_method ?? "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className="inline-block px-2 py-0.5 rounded-full text-[11px] font-medium capitalize"
                        style={{
                          color: paymentStatusColor(pmt.status),
                          backgroundColor: "color-mix(in srgb, currentColor 12%, transparent)",
                        }}
                      >
                        {pmt.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {pmt.reference_number ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Card variant="outlined" className="p-8 flex flex-col items-center gap-3 text-center">
            <Icon name="payments" size={48} className="text-[var(--md-sys-color-outline)]" aria-hidden />
            <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">
              No payments recorded yet.
            </p>
          </Card>
        )}
      </section>
    </div>
  );
}
