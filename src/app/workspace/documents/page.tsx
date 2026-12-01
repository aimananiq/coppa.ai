import Link from "next/link";
import type { Metadata } from "next";
import { CreateDocumentForm } from "@/components/documents/create-document-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMembership } from "@/lib/auth/dal";
import { documentTypeLabel } from "@/lib/documents/types";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Documents" };
const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default async function DocumentsPage() {
  const membership = await requireMembership();
  const supabase = await createClient();
  const [{ data: documents, error }, { data: templates }, { data: courses }] = await Promise.all([
    supabase
      .from("documents")
      .select("id, title, doc_type, status, current_version, updated_at, course:courses(code)")
      .eq("institution_id", membership.institutionId)
      .order("updated_at", { ascending: false })
      .limit(100),
    supabase
      .from("templates")
      .select("id, doc_type, name, version, status, institution_id")
      .or(`institution_id.is.null,institution_id.eq.${membership.institutionId}`)
      .neq("status", "retired")
      .order("name"),
    supabase.from("courses").select("id, code, name").eq("institution_id", membership.institutionId).order("code"),
  ]);
  const templateOptions = (templates ?? []).map((t) => ({
    id: t.id,
    docType: t.doc_type,
    label: `${t.name} v${t.version}${t.status === "verified" ? "" : " — unverified"}${t.institution_id ? "" : " (platform)"}`,
  }));
  const courseOptions = (courses ?? []).map((c) => ({ id: c.id, label: `${c.code} — ${c.name}` }));

  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
        <p className="text-sm text-muted-foreground">Versioned academic documents for {membership.institutionName}.</p>
      </header>

      {can(membership.role, "documents.create") && (
        <Card>
          <CardHeader>
            <CardTitle>New document</CardTitle>
            <CardDescription>Starts as a draft with version history.</CardDescription>
          </CardHeader>
          <CardContent>
            <CreateDocumentForm templates={templateOptions} courses={courseOptions} />
          </CardContent>
        </Card>
      )}

      {error ? (
        <p role="alert" className="text-sm text-destructive">Could not load documents.</p>
      ) : documents && documents.length > 0 ? (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Title</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 font-medium">Course</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Version</th>
                <th className="px-4 py-2 font-medium">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {documents.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-2">
                    <Link href={`/workspace/documents/${d.id}`} className="font-medium hover:underline">
                      {d.title}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{documentTypeLabel(d.doc_type)}</td>
                  <td className="px-4 py-2 text-muted-foreground">{d.course?.code ?? "—"}</td>
                  <td className="px-4 py-2"><Badge variant="secondary">{d.status}</Badge></td>
                  <td className="px-4 py-2">v{d.current_version}</td>
                  <td className="px-4 py-2 text-muted-foreground">{dateFmt.format(new Date(d.updated_at))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No documents yet.</p>
      )}
    </div>
  );
}
