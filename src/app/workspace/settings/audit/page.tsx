import type { Metadata } from "next";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Audit log" };
const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "medium" });

export default async function AuditPage() {
  const membership = await requireMembership();
  if (!can(membership.role, "audit.read")) {
    return <p className="text-sm text-muted-foreground">Only owners, administrators and QA officers can view the audit log.</p>;
  }
  const supabase = await createClient();
  const { data: logs, error } = await supabase
    .from("audit_logs")
    .select("id, action, entity_type, entity_id, details, created_at, actor_id")
    .eq("institution_id", membership.institutionId)
    .order("created_at", { ascending: false })
    .limit(200);
  const actorIds = [...new Set((logs ?? []).map((l) => l.actor_id).filter((v): v is string => Boolean(v)))];
  const { data: profiles } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", actorIds)
    : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const who = new Map((profiles ?? []).map((p) => [p.id, p.full_name ?? p.email ?? "Member"]));

  if (error) return <p role="alert" className="text-sm text-destructive">Could not load the audit log.</p>;
  if (!logs || logs.length === 0) return <p className="text-sm text-muted-foreground">No audit events yet.</p>;

  return (
    <div className="overflow-x-auto rounded-2xl border bg-card">
      <table className="w-full text-sm">
        <caption className="sr-only">Most recent 200 audit events</caption>
        <thead className="border-b bg-muted/50 text-left text-muted-foreground">
          <tr>
            <th className="px-4 py-2 font-medium">When</th>
            <th className="px-4 py-2 font-medium">Who</th>
            <th className="px-4 py-2 font-medium">Action</th>
            <th className="px-4 py-2 font-medium">Entity</th>
            <th className="px-4 py-2 font-medium">Details</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {logs.map((l) => (
            <tr key={l.id} className="align-top">
              <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">{dateFmt.format(new Date(l.created_at))}</td>
              <td className="px-4 py-2">{l.actor_id ? (who.get(l.actor_id) ?? "Former member") : "System"}</td>
              <td className="px-4 py-2"><code className="text-xs">{l.action}</code></td>
              <td className="px-4 py-2 text-xs text-muted-foreground">{l.entity_type}{l.entity_id ? ` · ${l.entity_id.slice(0, 8)}` : ""}</td>
              <td className="px-4 py-2 text-xs text-muted-foreground">
                {l.details && typeof l.details === "object" && Object.keys(l.details).length > 0 ? JSON.stringify(l.details) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
