import "server-only";

import type { Metadata } from "next";
import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { StatusChip } from "@/components/m3/status-chip";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "System Health — Admin" };

type ServiceStatus = "healthy" | "error" | "unreachable";

interface WahaSession {
  name: string;
  status: string;
  engine?: { engine?: string };
}

function serviceStatusVariant(s: ServiceStatus): "connected" | "failed" | "needs-attention" {
  if (s === "healthy") return "connected";
  if (s === "error") return "failed";
  return "needs-attention";
}

function serviceStatusLabel(s: ServiceStatus): string {
  if (s === "healthy") return "Healthy";
  if (s === "error") return "Error";
  return "Unreachable";
}

function elapsedLabel(startedAt: string): string {
  const ms = Date.now() - new Date(startedAt).getTime();
  const totalSec = Math.round(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m === 0) return `${s}s`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  if (h === 0) return `${m}m ${s}s`;
  return `${h}h ${rm}m`;
}

export default async function HealthPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createServiceClient() as any;

  // Section A: service health checks (parallel)
  const [wahaHealth, ariasetaHealth, appHealth] = await Promise.all([
    fetch("https://waha.coursefile.ai/api/sessions", {
      headers: { "X-Api-Key": process.env.WAHA_API_KEY ?? "" },
      signal: AbortSignal.timeout(5000),
    })
      .then((r) => (r.ok ? "healthy" : "error"))
      .catch(() => "unreachable") as Promise<ServiceStatus>,

    fetch("https://router.ariaseta.com/api/v1/models", {
      headers: { Authorization: `Bearer ${process.env.ANTHROPIC_API_KEY ?? ""}` },
      signal: AbortSignal.timeout(5000),
    })
      .then((r) => (r.ok ? "healthy" : "error"))
      .catch(() => "unreachable") as Promise<ServiceStatus>,

    fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/health`, {
      signal: AbortSignal.timeout(5000),
    })
      .then((r) => (r.ok ? "healthy" : "error"))
      .catch(() => "unreachable") as Promise<ServiceStatus>,
  ]);

  // Section B: active generations
  const { data: activeGens } = (await db
    .from("generation_events")
    .select(
      "id, institution_id, course_code, status, started_at, documents_generated",
    )
    .in("status", ["started", "extracting", "searching", "generating"])
    .order("started_at", { ascending: false })) as {
    data: Array<{
      id: string;
      institution_id: string;
      course_code: string | null;
      status: string;
      started_at: string;
      documents_generated: number | null;
    }> | null;
  };

  // Section C: stale generations (stuck > 1 hour)
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data: stale } = (await db
    .from("generation_events")
    .select("id, institution_id, course_code, status, started_at")
    .in("status", ["started", "extracting", "searching", "generating"])
    .lt("started_at", oneHourAgo)) as {
    data: Array<{
      id: string;
      institution_id: string;
      course_code: string | null;
      status: string;
      started_at: string;
    }> | null;
  };

  // Section D: storage usage
  const { count: totalDocs } = (await db
    .from("coursefile_documents")
    .select("*", { count: "exact", head: true })) as { count: number | null };

  // Section E: WAHA sessions (only if healthy)
  let sessions: WahaSession[] = [];
  if (wahaHealth === "healthy") {
    sessions = await fetch("https://waha.coursefile.ai/api/sessions", {
      headers: { "X-Api-Key": process.env.WAHA_API_KEY ?? "" },
    })
      .then((r) => r.json())
      .catch(() => []) as WahaSession[];
    if (!Array.isArray(sessions)) sessions = [];
  }

  // Institution names for active / stale gens
  const allInstIds = [
    ...new Set([
      ...(activeGens ?? []).map((g) => g.institution_id),
      ...(stale ?? []).map((g) => g.institution_id),
    ]),
  ];
  const { data: institutions } =
    allInstIds.length > 0
      ? ((await db
          .from("institutions")
          .select("id, name")
          .in("id", allInstIds)) as {
          data: Array<{ id: string; name: string }> | null;
        })
      : { data: [] as Array<{ id: string; name: string }> };
  const instMap = new Map((institutions ?? []).map((i) => [i.id, i.name]));

  const services: Array<{ name: string; icon: string; status: ServiceStatus; url: string }> = [
    { name: "WAHA (WhatsApp)", icon: "chat", status: wahaHealth, url: "https://waha.coursefile.ai" },
    { name: "Ariaseta Router", icon: "hub", status: ariasetaHealth, url: "https://router.ariaseta.com" },
    { name: "App / API", icon: "web", status: appHealth, url: process.env.NEXT_PUBLIC_APP_URL ?? "" },
  ];

  return (
    <div className="grid gap-8 max-w-5xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link
          href="/workspace/admin"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] focus-visible:outline-2 focus-visible:outline-offset-2"
          aria-label="Back to Admin Dashboard"
        >
          <Icon name="arrow_back" size={20} aria-hidden />
        </Link>
        <div>
          <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
            System Health
          </h1>
          <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
            Live service status and active jobs.
          </p>
        </div>
      </div>

      {/* Section A: Services */}
      <section aria-labelledby="services-heading">
        <h2
          id="services-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Services
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {services.map((svc) => (
            <Card key={svc.name} variant="outlined" className="p-5 grid gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="size-10 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: "var(--md-sys-color-surface-container)",
                    color: "var(--md-sys-color-on-surface-variant)",
                  }}
                >
                  <Icon name={svc.icon} size={20} aria-hidden />
                </div>
                <p className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)]">
                  {svc.name}
                </p>
              </div>
              <StatusChip
                variant={serviceStatusVariant(svc.status)}
                // Override label via aria — StatusChip renders its own label
              />
              <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]" aria-hidden>
                {serviceStatusLabel(svc.status)}
              </p>
            </Card>
          ))}
        </div>
      </section>

      {/* Section B: Active Generations */}
      <section aria-labelledby="active-heading">
        <h2
          id="active-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Active Generations
          {(activeGens ?? []).length > 0 && (
            <span
              className="ml-3 inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-medium tabular-nums"
              style={{
                backgroundColor: "var(--md-sys-color-secondary-container)",
                color: "var(--md-sys-color-on-secondary-container)",
              }}
            >
              {activeGens!.length}
            </span>
          )}
        </h2>
        {(activeGens ?? []).length === 0 ? (
          <Card variant="outlined" className="p-8 flex flex-col items-center gap-3 text-center">
            <Icon name="check_circle" size={40} className="text-[var(--md-sys-color-outline)]" aria-hidden />
            <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">
              No active generations.
            </p>
          </Card>
        ) : (
          <div className="overflow-x-auto rounded-[12px] border" style={{ borderColor: "var(--md-sys-color-outline-variant)" }}>
            <table className="w-full text-[13px] leading-[20px]" aria-label="Active generation events">
              <thead>
                <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                  {["Institution", "Course", "Status", "Docs", "Elapsed", "Started"].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="px-4 py-3 text-left font-medium whitespace-nowrap text-[var(--md-sys-color-on-surface-variant)]"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {activeGens!.map((gen, idx) => (
                  <tr
                    key={gen.id}
                    className="border-t"
                    style={
                      idx % 2 !== 0
                        ? { backgroundColor: "var(--md-sys-color-surface-container-low)" }
                        : undefined
                    }
                  >
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {instMap.get(gen.institution_id) ?? gen.institution_id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                      {gen.course_code ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusChip variant="processing" />
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)]">
                      {gen.documents_generated ?? 0}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                      {elapsedLabel(gen.started_at)}
                    </td>
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {new Date(gen.started_at).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section C: Stale Generations */}
      {(stale ?? []).length > 0 && (
        <section aria-labelledby="stale-heading">
          <h2
            id="stale-heading"
            className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
          >
            Stale Generations
            <span
              className="ml-3 inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-medium tabular-nums"
              style={{
                backgroundColor: "var(--md-sys-color-error-container)",
                color: "var(--md-sys-color-on-error-container)",
              }}
            >
              {stale!.length}
            </span>
          </h2>
          <div
            className="mb-3 flex items-center gap-2 rounded-[12px] border p-4 text-[14px]"
            style={{
              borderColor: "var(--md-sys-color-error)",
              backgroundColor: "color-mix(in srgb, var(--md-sys-color-error-container) 40%, transparent)",
              color: "var(--md-sys-color-on-error-container)",
            }}
            role="alert"
          >
            <Icon name="warning" size={20} aria-hidden />
            These generations have been running for over 1 hour and may be stuck.
          </div>
          <div className="overflow-x-auto rounded-[12px] border" style={{ borderColor: "var(--md-sys-color-outline-variant)" }}>
            <table className="w-full text-[13px] leading-[20px]" aria-label="Stale generation events">
              <thead>
                <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                  {["Institution", "Course", "Status", "Stuck for", "Started", "Action"].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="px-4 py-3 text-left font-medium whitespace-nowrap text-[var(--md-sys-color-on-surface-variant)]"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stale!.map((gen, idx) => (
                  <tr
                    key={gen.id}
                    className="border-t"
                    style={
                      idx % 2 !== 0
                        ? { backgroundColor: "var(--md-sys-color-surface-container-low)" }
                        : undefined
                    }
                  >
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {instMap.get(gen.institution_id) ?? gen.institution_id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                      {gen.course_code ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusChip variant="needs-attention" />
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                      {elapsedLabel(gen.started_at)}
                    </td>
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {new Date(gen.started_at).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-4 py-3">
                      {/* Mark as Failed — wired in a future action */}
                      <span
                        className="inline-flex h-7 items-center rounded-full px-3 text-[12px] font-medium cursor-not-allowed opacity-50"
                        style={{
                          backgroundColor: "var(--md-sys-color-error-container)",
                          color: "var(--md-sys-color-on-error-container)",
                        }}
                        title="Mark as failed — action not yet wired"
                        aria-disabled="true"
                      >
                        Mark as failed
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Section D: Storage */}
      <section aria-labelledby="storage-heading">
        <h2
          id="storage-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Storage
        </h2>
        <Card variant="outlined" className="p-6 flex items-center gap-4 max-w-sm">
          <div
            className="size-12 rounded-full flex items-center justify-center shrink-0"
            style={{
              backgroundColor: "var(--md-sys-color-primary-container)",
              color: "var(--md-sys-color-on-primary-container)",
            }}
          >
            <Icon name="folder" size={24} aria-hidden />
          </div>
          <div>
            <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              {(totalDocs ?? 0).toLocaleString()}
            </p>
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
              coursefile documents stored
            </p>
          </div>
        </Card>
      </section>

      {/* Section E: WAHA Sessions */}
      <section aria-labelledby="waha-heading">
        <h2
          id="waha-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          WAHA Sessions
        </h2>
        {wahaHealth !== "healthy" ? (
          <Card variant="outlined" className="p-6 flex items-center gap-3">
            <Icon name="signal_disconnected" size={24} className="text-[var(--md-sys-color-outline)]" aria-hidden />
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
              WAHA is {wahaHealth} — session list unavailable.
            </p>
          </Card>
        ) : sessions.length === 0 ? (
          <Card variant="outlined" className="p-6 flex items-center gap-3">
            <Icon name="chat_bubble_outline" size={24} className="text-[var(--md-sys-color-outline)]" aria-hidden />
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
              No WAHA sessions found.
            </p>
          </Card>
        ) : (
          <div className="overflow-x-auto rounded-[12px] border" style={{ borderColor: "var(--md-sys-color-outline-variant)" }}>
            <table className="w-full text-[13px] leading-[20px]" aria-label="WAHA sessions">
              <thead>
                <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                  {["Session name", "Status", "Engine"].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="px-4 py-3 text-left font-medium whitespace-nowrap text-[var(--md-sys-color-on-surface-variant)]"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sessions.map((s, idx) => {
                  const isWorking = s.status === "WORKING";
                  return (
                    <tr
                      key={s.name}
                      className="border-t"
                      style={
                        idx % 2 !== 0
                          ? { backgroundColor: "var(--md-sys-color-surface-container-low)" }
                          : undefined
                      }
                    >
                      <td className="px-4 py-3 font-medium text-[var(--md-sys-color-on-surface)]">
                        {s.name}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className="inline-flex h-6 items-center rounded-[6px] px-2 text-[11px] font-semibold uppercase tracking-[0.5px]"
                          style={{
                            backgroundColor: isWorking
                              ? "color-mix(in srgb, var(--md-score-excellent-container) 70%, transparent)"
                              : "var(--md-sys-color-surface-container-highest)",
                            color: isWorking
                              ? "var(--md-score-excellent-on)"
                              : "var(--md-sys-color-on-surface-variant)",
                          }}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)]">
                        {s.engine?.engine ?? "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
