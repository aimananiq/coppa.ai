import "server-only";

import type { Metadata } from "next";
import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { ScoreRing } from "@/components/m3/score-ring";
import { StatusChip } from "@/components/m3/status-chip";
import { formatTokens, formatDuration } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin Dashboard" };

type GenerationStatus = "started" | "extracting" | "searching" | "generating" | "completed" | "failed";

interface GenerationEvent {
  id: string;
  course_code: string | null;
  course_name: string | null;
  status: GenerationStatus;
  documents_generated: number | null;
  avg_quality_score: number | null;
  total_tokens: number | null;
  cost_myr: number | null;
  duration_ms: number | null;
  channel: string | null;
  model: string | null;
  started_at: string;
  completed_at: string | null;
}

function statusToVariant(status: GenerationStatus): "completed" | "processing" | "failed" | "needs-review" {
  if (status === "completed") return "completed";
  if (status === "failed") return "failed";
  return "processing";
}

const DOC_PROFILES = [
  { id: "table4", title: "Table 4 Improvement", icon: "assignment_turned_in", sections: 5, description: "Course info, CLOs, SLT, compliance findings" },
  { id: "textbook", title: "Textbook Outline", icon: "menu_book", sections: 3, description: "14 chapters, learning objectives, references" },
  { id: "lesson_plan", title: "Lesson Plan", icon: "calendar_today", sections: 5, description: "14 weeks, activities, assessment briefs" },
  { id: "jsu", title: "JSU CLO-PLO Analysis", icon: "account_tree", sections: 7, description: "Weighted mark matrix, item-level mapping, coverage" },
  { id: "cap", title: "Course Assessment Plan", icon: "check_box", sections: 4, description: "Rubrics, 4 performance levels, criteria" },
  { id: "teaching_activities", title: "Teaching Activities", icon: "group", sections: 6, description: "14 weeks, pedagogical methods, SLT-aware" },
  { id: "cqi", title: "CQI Report", icon: "trending_up", sections: 8, description: "Attainment, action plan, triggers, 65% benchmark" },
];

export default async function AdminPage() {
  // Service role client — bypasses RLS for platform-wide queries
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createServiceClient() as any;

  // Section A: platform-wide stats
  const [
    { count: totalCount },
    { count: completedCount },
    { count: failedCount },
    { data: scoreRow },
    { data: tokensRow },
    { data: costRow },
    { count: institutionCount },
    { count: userCount },
  ] = await Promise.all([
    db.from("generation_events").select("*", { count: "exact", head: true }) as Promise<{ count: number | null }>,
    db.from("generation_events").select("*", { count: "exact", head: true }).eq("status", "completed") as Promise<{ count: number | null }>,
    db.from("generation_events").select("*", { count: "exact", head: true }).eq("status", "failed") as Promise<{ count: number | null }>,
    db.from("generation_events").select("avg_quality_score").eq("status", "completed") as Promise<{ data: Array<{ avg_quality_score: number | null }> | null }>,
    db.from("generation_events").select("total_tokens") as Promise<{ data: Array<{ total_tokens: number | null }> | null }>,
    db.from("generation_events").select("cost_myr") as Promise<{ data: Array<{ cost_myr: number | null }> | null }>,
    db.from("institutions").select("*", { count: "exact", head: true }) as Promise<{ count: number | null }>,
    db.from("memberships").select("user_id", { count: "exact", head: true }) as Promise<{ count: number | null }>,
  ]);

  const avgScore = scoreRow && scoreRow.length > 0
    ? Math.round(scoreRow.reduce((sum, r) => sum + (r.avg_quality_score ?? 0), 0) / scoreRow.length)
    : null;
  const sumTokens = tokensRow ? tokensRow.reduce((sum, r) => sum + (r.total_tokens ?? 0), 0) : 0;
  const sumCost = costRow ? costRow.reduce((sum, r) => sum + (r.cost_myr ?? 0), 0) : 0;

  // Section B: all credit balances
  const { data: allBalances } = await db.from("credit_balances").select("institution_id, monthly_credits, purchased_credits") as { data: Array<{ institution_id: string; monthly_credits: number; purchased_credits: number }> | null };
  const totalCreditsAll = (allBalances ?? []).reduce((sum, b) => sum + b.monthly_credits + b.purchased_credits, 0);

  // Section C: recent generations (platform-wide)
  const { data: events } = await db
    .from("generation_events")
    .select("id, course_code, course_name, status, documents_generated, avg_quality_score, total_tokens, cost_myr, duration_ms, channel, model, started_at, completed_at, institution_id, user_id")
    .order("started_at", { ascending: false })
    .limit(30) as { data: (GenerationEvent & { institution_id: string; user_id: string | null })[] | null };

  // Get institution names and user emails for display
  const instIds = [...new Set((events ?? []).map(e => e.institution_id))];
  const userIds = [...new Set((events ?? []).map(e => e.user_id).filter(Boolean))] as string[];
  const [{ data: institutions }, { data: authData }] = await Promise.all([
    instIds.length > 0
      ? db.from("institutions").select("id, name").in("id", instIds) as Promise<{ data: Array<{ id: string; name: string }> | null }>
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
    userIds.length > 0
      ? db.auth.admin.listUsers({ page: 1, perPage: 100 }) as Promise<{ data: { users: Array<{ id: string; email?: string; user_metadata?: { full_name?: string } }> } }>
      : Promise.resolve({ data: { users: [] } }),
  ]);
  const instMap = new Map((institutions ?? []).map(i => [i.id, i.name]));
  const userMap = new Map((authData?.users ?? []).map(u => [u.id, u.user_metadata?.full_name || u.email || u.id.slice(0, 8)]));

  return (
    <div className="grid gap-8 max-w-6xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          Admin Dashboard
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Platform-wide overview — {institutionCount ?? 0} institutions, {userCount ?? 0} users.
        </p>
      </div>

      {/* Section A: System Overview */}
      <section aria-labelledby="overview-heading">
        <h2 id="overview-heading" className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
          System Overview
        </h2>
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Total Generations
            </p>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              {totalCount ?? 0}
            </p>
          </Card>

          <Card variant="filled" className="p-5 grid gap-1" style={{ backgroundColor: "color-mix(in srgb, var(--md-score-excellent-container) 60%, transparent)" }}>
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Completed
            </p>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal" style={{ color: "var(--md-score-excellent)" }}>
              {completedCount ?? 0}
            </p>
          </Card>

          <Card
            variant="filled"
            className="p-5 grid gap-1"
            style={(failedCount ?? 0) > 0 ? { backgroundColor: "color-mix(in srgb, var(--md-sys-color-error-container) 60%, transparent)" } : undefined}
          >
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Failed
            </p>
            <p
              className="text-[32px] leading-[40px] tabular-nums font-normal"
              style={{ color: (failedCount ?? 0) > 0 ? "var(--md-sys-color-error)" : "var(--md-sys-color-on-surface)" }}
            >
              {failedCount ?? 0}
            </p>
          </Card>

          <Card variant="filled" className="p-5 flex items-center gap-3">
            {avgScore != null ? (
              <>
                <ScoreRing score={avgScore} size={40} />
                <div>
                  <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
                    Avg Score
                  </p>
                  <p className="text-[16px] leading-[24px] tabular-nums text-[var(--md-sys-color-on-surface)]">
                    {avgScore}%
                  </p>
                </div>
              </>
            ) : (
              <div>
                <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
                  Avg Score
                </p>
                <p className="text-[32px] leading-[40px] text-[var(--md-sys-color-on-surface)]">—</p>
              </div>
            )}
          </Card>

          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Total Tokens
            </p>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              {formatTokens(sumTokens)}
            </p>
          </Card>

          <Card variant="filled" className="p-5 grid gap-1">
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              Total Cost
            </p>
            <p className="text-[28px] leading-[36px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              RM {sumCost.toFixed(2)}
            </p>
          </Card>
        </div>
      </section>

      {/* Section B: Platform Credits */}
      <section aria-labelledby="credits-heading">
        <h2 id="credits-heading" className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
          Platform Credits
        </h2>
        <Card variant="outlined" className="p-6 grid gap-3 max-w-sm">
          <div className="flex items-center gap-2">
            <Icon name="bolt" size={24} className="text-[var(--md-sys-color-primary)]" aria-hidden />
            <p className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
              {totalCreditsAll} <span className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">total credits across all institutions</span>
            </p>
          </div>
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
            {(allBalances ?? []).length} institutions with credit balances
          </p>
        </Card>
      </section>

      {/* Section C: Recent Generations */}
      <section aria-labelledby="recent-heading">
        <div className="flex items-center justify-between mb-4">
          <h2 id="recent-heading" className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
            Recent Generations
          </h2>
          <Link
            href="/workspace/admin/generations"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--md-sys-color-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            View all
            <Icon name="arrow_forward" size={18} aria-hidden />
          </Link>
        </div>
        {events && events.length > 0 ? (
          <div className="overflow-x-auto rounded-[12px] border" style={{ borderColor: "var(--md-sys-color-outline-variant)" }}>
            <table className="w-full text-[13px] leading-[20px]" aria-label="Recent generation events">
              <thead>
                <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                  {["Course", "User", "Status", "Docs", "Score", "Tokens", "Cost", "Duration", "Channel", "Started"].map((h) => (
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
                {events.map((ev, idx) => {
                  const score = ev.avg_quality_score != null
                    ? (ev.avg_quality_score > 1 ? Math.round(ev.avg_quality_score) : Math.round(ev.avg_quality_score * 100))
                    : null;
                  return (
                    <tr
                      key={ev.id}
                      style={idx % 2 === 0 ? undefined : { backgroundColor: "var(--md-sys-color-surface-container-low)" }}
                      className="border-t"
                    >
                      <td className="px-4 py-3 font-medium text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                        <div>{ev.course_code ?? "—"}</div>
                        {ev.course_name && (
                          <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] truncate max-w-[180px]">
                            {ev.course_name}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[var(--md-sys-color-on-surface)] whitespace-nowrap truncate max-w-[150px]">
                        {ev.user_id ? userMap.get(ev.user_id) ?? ev.user_id.slice(0, 8) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusChip variant={statusToVariant(ev.status)} />
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)]">
                        {ev.documents_generated ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        {score != null ? <ScoreRing score={score} size={28} /> : <span className="text-[var(--md-sys-color-on-surface-variant)]">—</span>}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                        {formatTokens(ev.total_tokens)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                        {ev.cost_myr != null ? `RM ${ev.cost_myr.toFixed(2)}` : "—"}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                        {formatDuration(ev.duration_ms)}
                      </td>
                      <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap capitalize">
                        {ev.channel ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                        {ev.started_at
                          ? new Date(ev.started_at).toLocaleDateString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Card variant="outlined" className="p-8 flex flex-col items-center gap-3 text-center">
            <Icon name="data_table" size={48} className="text-[var(--md-sys-color-outline)]" aria-hidden />
            <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">No generation events yet.</p>
          </Card>
        )}
      </section>

      {/* Section D: Document Profile Overview */}
      <section aria-labelledby="profiles-heading">
        <div className="flex items-center justify-between mb-4">
          <h2 id="profiles-heading" className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
            Document Profiles
          </h2>
          <Link
            href="/workspace/admin/profiles"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--md-sys-color-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            View all
            <Icon name="arrow_forward" size={18} aria-hidden />
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {DOC_PROFILES.map((profile) => (
            <Card key={profile.id} variant="outlined" className="p-5 grid gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="size-10 rounded-full flex items-center justify-center shrink-0"
                  style={{ backgroundColor: "var(--md-sys-color-primary-container)", color: "var(--md-sys-color-on-primary-container)" }}
                >
                  <Icon name={profile.icon} size={20} aria-hidden />
                </div>
                <p className="text-[14px] font-medium leading-[20px] text-[var(--md-sys-color-on-surface)]">
                  {profile.title}
                </p>
              </div>
              <p className="text-[13px] text-[var(--md-sys-color-on-surface-variant)] leading-[18px]">
                {profile.description}
              </p>
              <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                {profile.sections} sections
              </p>
              <Link
                href="/workspace/admin/profiles"
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--md-sys-color-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 w-fit"
              >
                View profile
                <Icon name="arrow_forward" size={18} aria-hidden />
              </Link>
            </Card>
          ))}
        </div>
      </section>

      {/* Quick Nav */}
      <section aria-labelledby="admin-tools-heading">
        <h2
          id="admin-tools-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Admin Tools
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { href: "/workspace/admin/tenants", icon: "apartment", title: "Tenants", desc: "Manage institutions" },
            { href: "/workspace/admin/users", icon: "group", title: "Users", desc: "All registered users" },
            { href: "/workspace/admin/health", icon: "monitor_heart", title: "System Health", desc: "Services & active jobs" },
            { href: "/workspace/admin/generations", icon: "history", title: "Generations", desc: "Full generation history" },
            { href: "/workspace/admin/profiles", icon: "tune", title: "Doc Profiles", desc: "Generation config" },
            { href: "/workspace/admin/finance", icon: "payments", title: "Finance", desc: "Revenue, costs & credits" },
            { href: "/workspace/admin/whatsapp", icon: "chat", title: "WhatsApp", desc: "Contacts & conversations" },
            { href: "/workspace/admin/vouchers", icon: "confirmation_number", title: "Vouchers", desc: "Manage voucher codes" },
            { href: "/workspace/admin/surveys", icon: "poll", title: "Surveys", desc: "Research survey responses" },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-[16px] border border-[var(--md-sys-color-outline-variant)] p-4 hover:bg-[var(--md-sys-color-surface-variant)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <div className="flex items-center gap-3 mb-2">
                <Icon name={item.icon} size={24} className="text-[var(--md-sys-color-primary)]" aria-hidden />
                <p className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">{item.title}</p>
              </div>
              <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">{item.desc}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
