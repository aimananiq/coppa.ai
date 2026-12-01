import Link from "next/link";
import type { Metadata } from "next";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAgent, isAgentId, listAgents } from "@/lib/agents/registry";
import { requireMembership, requireUser } from "@/lib/auth/dal";
import { documentTypeLabel } from "@/lib/documents/types";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/rbac/roles";

export const metadata: Metadata = { title: "Dashboard" };

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default async function DashboardPage() {
  const user = await requireUser();
  const membership = await requireMembership();
  const supabase = await createClient();
  const reviewer = can(membership.role, "documents.approve");
  const [{ data: documents }, { data: conversations }, { data: awaiting }] = await Promise.all([
    supabase
      .from("documents")
      .select("id, title, doc_type, status, updated_at")
      .eq("institution_id", membership.institutionId)
      .order("updated_at", { ascending: false })
      .limit(5),
    supabase
      .from("conversations")
      .select("id, title, agent_id, updated_at")
      .eq("institution_id", membership.institutionId)
      .order("updated_at", { ascending: false })
      .limit(5),
    reviewer
      ? supabase
          .from("documents")
          .select("id, title, doc_type, submitted_at, created_by, submitted_by")
          .eq("institution_id", membership.institutionId)
          .eq("status", "in_review")
          .order("submitted_at", { ascending: true })
          .limit(20)
      : Promise.resolve({ data: [] as { id: string; title: string; doc_type: string; submitted_at: string | null; created_by: string; submitted_by: string | null }[] }),
  ]);
  const toReview = (awaiting ?? []).filter((d) => d.created_by !== user.id && d.submitted_by !== user.id);

  return (
    <div className="mx-auto grid max-w-6xl gap-8 p-4 sm:p-8">
      <header>
        <p className="text-sm text-muted-foreground">{membership.institutionName}</p>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome{user.fullName ? `, ${user.fullName}` : ""}</h1>
      </header>

      <section aria-labelledby="agents-heading" className="grid gap-4">
        <h2 id="agents-heading" className="font-semibold">
          Your agents
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {listAgents().map((agent) => (
            <li key={agent.id}>
              <Link
                href={`/workspace/agents/${agent.id}`}
                className="flex h-full gap-3 rounded-2xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/40"
              >
                <AgentAvatar agent={agent} />
                <span>
                  <span className="block font-semibold">{agent.codename}</span>
                  <span className="block text-sm text-primary">{agent.title}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{agent.summary}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {reviewer && (
        <Card>
          <CardHeader>
            <CardTitle>Awaiting your review</CardTitle>
            <CardDescription>Documents submitted by colleagues</CardDescription>
          </CardHeader>
          <CardContent>
            {toReview.length > 0 ? (
              <ul className="divide-y">
                {toReview.map((d) => (
                  <li key={d.id} className="py-2">
                    <Link href={`/workspace/documents/${d.id}`} className="font-medium hover:underline">{d.title}</Link>
                    <p className="text-xs text-muted-foreground">
                      {documentTypeLabel(d.doc_type)}
                      {d.submitted_at ? ` · submitted ${dateFmt.format(new Date(d.submitted_at))}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing to review.</p>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent documents</CardTitle>
            <CardDescription>Latest drafts in this institution</CardDescription>
          </CardHeader>
          <CardContent>
            {documents && documents.length > 0 ? (
              <ul className="divide-y">
                {documents.map((d) => (
                  <li key={d.id} className="py-2">
                    <Link href={`/workspace/documents/${d.id}`} className="font-medium hover:underline">
                      {d.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {documentTypeLabel(d.doc_type)} · {d.status} · {dateFmt.format(new Date(d.updated_at))}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No documents yet. <Link href="/workspace/documents" className="text-primary hover:underline">Create one</Link>.
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Recent conversations</CardTitle>
            <CardDescription>Your private agent sessions</CardDescription>
          </CardHeader>
          <CardContent>
            {conversations && conversations.length > 0 ? (
              <ul className="divide-y">
                {conversations.map((c) => (
                  <li key={c.id} className="py-2">
                    <Link href={`/workspace/agents/${c.agent_id}?c=${c.id}`} className="font-medium hover:underline">
                      {c.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {isAgentId(c.agent_id) ? getAgent(c.agent_id).codename : c.agent_id} · {dateFmt.format(new Date(c.updated_at))}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No conversations yet. Start with <Link href="/workspace/agents/jarvis" className="text-primary hover:underline">JARVIS</Link>.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
