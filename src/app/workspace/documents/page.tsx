import type { Metadata } from "next";
import { DocumentsList } from "@/components/documents/documents-list";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Documents" };

export default async function DocumentsPage() {
  const membership = await requireMembership();
  const supabase = await createClient();
  const [{ data: documents }, { data: templates }, { data: courses }] = await Promise.all([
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
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-6">
      <header>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">Documents</h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Versioned academic documents for {membership.institutionName}.
        </p>
      </header>

      <DocumentsList
        documents={documents ?? []}
        templates={templateOptions}
        courses={courseOptions}
        canCreate={can(membership.role, "documents.create")}
      />
    </div>
  );
}
