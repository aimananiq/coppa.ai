import "server-only";

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "WhatsApp Analytics — Admin" };

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function maskPhone(phone: string | null): string {
  if (!phone) return "—";
  return `...${phone.slice(-4)}`;
}

function tokenStatus(token: {
  claimed_at: string | null;
  expires_at: string | null;
}): { label: string; color: string; bg: string } {
  if (token.claimed_at) {
    return {
      label: "Claimed",
      color: "var(--md-score-excellent)",
      bg: "color-mix(in srgb, var(--md-score-excellent-container) 60%, transparent)",
    };
  }
  if (token.expires_at && new Date(token.expires_at) < new Date()) {
    return {
      label: "Expired",
      color: "var(--md-sys-color-error)",
      bg: "color-mix(in srgb, var(--md-sys-color-error-container) 60%, transparent)",
    };
  }
  return {
    label: "Pending",
    color: "var(--md-sys-color-primary)",
    bg: "color-mix(in srgb, var(--md-sys-color-primary-container) 60%, transparent)",
  };
}

export default async function WhatsAppAnalyticsPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createServiceClient() as any;

  const [
    { data: contacts },
    { data: conversations },
    { count: totalMessages },
    { data: claimTokens },
    { data: institutions },
  ] = await Promise.all([
    db
      .from("whatsapp_contacts")
      .select("id, institution_id, phone, display_name, created_at")
      .order("created_at", { ascending: false }) as Promise<{
      data: Array<{ id: string; institution_id: string; phone: string | null; display_name: string | null; created_at: string }> | null;
    }>,
    db
      .from("whatsapp_conversations")
      .select("id, institution_id, contact_id, agent_id, title, created_at, updated_at")
      .order("updated_at", { ascending: false })
      .limit(50) as Promise<{
      data: Array<{ id: string; institution_id: string; contact_id: string | null; agent_id: string | null; title: string | null; created_at: string; updated_at: string }> | null;
    }>,
    db
      .from("whatsapp_messages")
      .select("*", { count: "exact", head: true }) as Promise<{ count: number | null }>,
    db
      .from("whatsapp_claim_tokens")
      .select("id, institution_id, phone, claimed_at, expires_at, created_at")
      .order("created_at", { ascending: false })
      .limit(20) as Promise<{
      data: Array<{ id: string; institution_id: string; phone: string | null; claimed_at: string | null; expires_at: string | null; created_at: string }> | null;
    }>,
    db
      .from("institutions")
      .select("id, name") as Promise<{ data: Array<{ id: string; name: string }> | null }>,
  ]);

  const instMap = new Map((institutions ?? []).map((i) => [i.id, i.name]));

  const totalContacts = contacts?.length ?? 0;
  const totalConversations = conversations?.length ?? 0;
  const totalTokenCount = claimTokens?.length ?? 0;
  const claimedCount = (claimTokens ?? []).filter((t) => t.claimed_at).length;
  const pendingCount = totalTokenCount - claimedCount;

  return (
    <div className="grid gap-8 max-w-6xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          WhatsApp Analytics
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Contacts, conversations, messages and claim tokens across all institutions.
        </p>
      </div>

      {/* Section A: Overview Cards */}
      <section aria-labelledby="wa-overview-heading">
        <h2
          id="wa-overview-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Overview
        </h2>
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-4">
          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Total Contacts
            </p>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              {totalContacts}
            </p>
          </Card>

          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Total Conversations
            </p>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              {totalConversations}
            </p>
          </Card>

          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Total Messages
            </p>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              {totalMessages ?? 0}
            </p>
          </Card>

          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Claim Tokens
            </p>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              {totalTokenCount}
            </p>
            {totalTokenCount > 0 && (
              <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                {claimedCount} claimed · {pendingCount} pending
              </p>
            )}
          </Card>
        </div>
      </section>

      {/* Section B: Recent Contacts */}
      <section aria-labelledby="wa-contacts-heading">
        <h2
          id="wa-contacts-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Recent Contacts
        </h2>
        {contacts && contacts.length > 0 ? (
          <div
            className="overflow-x-auto rounded-[12px] border"
            style={{ borderColor: "var(--md-sys-color-outline-variant)" }}
          >
            <table
              className="w-full text-[13px] leading-[20px]"
              aria-label="Recent WhatsApp contacts"
            >
              <thead>
                <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                  {["Phone", "Name", "Institution", "Joined"].map((h) => (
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
                {contacts.map((c, idx) => (
                  <tr
                    key={c.id}
                    style={
                      idx % 2 === 0
                        ? undefined
                        : { backgroundColor: "var(--md-sys-color-surface-container-low)" }
                    }
                    className="border-t"
                  >
                    <td className="px-4 py-3 font-mono text-[12px] text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {maskPhone(c.phone)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                      {c.display_name ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {instMap.get(c.institution_id) ?? c.institution_id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {formatDate(c.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Card variant="outlined" className="p-8 flex flex-col items-center gap-3 text-center">
            <Icon name="contacts" size={48} className="text-[var(--md-sys-color-outline)]" aria-hidden />
            <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">
              No WhatsApp contacts yet.
            </p>
          </Card>
        )}
      </section>

      {/* Section C: Recent Conversations */}
      <section aria-labelledby="wa-convs-heading">
        <h2
          id="wa-convs-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Recent Conversations
        </h2>
        {conversations && conversations.length > 0 ? (
          <div
            className="overflow-x-auto rounded-[12px] border"
            style={{ borderColor: "var(--md-sys-color-outline-variant)" }}
          >
            <table
              className="w-full text-[13px] leading-[20px]"
              aria-label="Recent WhatsApp conversations"
            >
              <thead>
                <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                  {["Title", "Institution", "Agent", "Last Active"].map((h) => (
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
                {conversations.map((conv, idx) => (
                  <tr
                    key={conv.id}
                    style={
                      idx % 2 === 0
                        ? undefined
                        : { backgroundColor: "var(--md-sys-color-surface-container-low)" }
                    }
                    className="border-t"
                  >
                    <td className="px-4 py-3 font-medium text-[var(--md-sys-color-on-surface)] max-w-[220px] truncate">
                      {conv.title ?? "Untitled"}
                    </td>
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {instMap.get(conv.institution_id) ?? conv.institution_id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {conv.agent_id ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {formatDate(conv.updated_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Card variant="outlined" className="p-8 flex flex-col items-center gap-3 text-center">
            <Icon name="chat" size={48} className="text-[var(--md-sys-color-outline)]" aria-hidden />
            <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">
              No conversations yet.
            </p>
          </Card>
        )}
      </section>

      {/* Section D: Claim Tokens */}
      <section aria-labelledby="wa-tokens-heading">
        <h2
          id="wa-tokens-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Claim Tokens
        </h2>
        {claimTokens && claimTokens.length > 0 ? (
          <div
            className="overflow-x-auto rounded-[12px] border"
            style={{ borderColor: "var(--md-sys-color-outline-variant)" }}
          >
            <table
              className="w-full text-[13px] leading-[20px]"
              aria-label="WhatsApp claim tokens"
            >
              <thead>
                <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                  {["Phone", "Institution", "Status", "Created", "Expires"].map((h) => (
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
                {claimTokens.map((token, idx) => {
                  const st = tokenStatus(token);
                  return (
                    <tr
                      key={token.id}
                      style={
                        idx % 2 === 0
                          ? undefined
                          : { backgroundColor: "var(--md-sys-color-surface-container-low)" }
                      }
                      className="border-t"
                    >
                      <td className="px-4 py-3 font-mono text-[12px] text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                        {maskPhone(token.phone)}
                      </td>
                      <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                        {instMap.get(token.institution_id) ?? token.institution_id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className="inline-block px-2 py-0.5 rounded-full text-[11px] font-medium"
                          style={{ color: st.color, backgroundColor: st.bg }}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                        {formatDate(token.created_at)}
                      </td>
                      <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                        {formatDate(token.expires_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Card variant="outlined" className="p-8 flex flex-col items-center gap-3 text-center">
            <Icon name="key" size={48} className="text-[var(--md-sys-color-outline)]" aria-hidden />
            <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">
              No claim tokens issued yet.
            </p>
          </Card>
        )}
      </section>
    </div>
  );
}
