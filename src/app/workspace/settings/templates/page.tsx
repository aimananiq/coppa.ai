import type { Metadata } from "next";
import { z } from "zod";
import Link from "next/link";
import { ActionForm } from "@/components/app/action-form";
import { Card } from "@/components/m3/card";
import { StatusChip } from "@/components/m3/status-chip";
import { createTemplate, deleteDraftTemplate, retireTemplate, verifyTemplate } from "@/lib/actions/templates";
import { requireMembership } from "@/lib/auth/dal";
import { documentTypeLabel } from "@/lib/documents/types";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";
import { templateDefinitionSchema } from "@/lib/templates/schema";

export const metadata: Metadata = { title: "Templates" };

type TemplateStatus = "draft_unverified" | "verified" | "retired";

function templateStatusVariant(status: TemplateStatus) {
  if (status === "verified") return "completed" as const;
  if (status === "retired") return "not-configured" as const;
  return "needs-attention" as const;
}

export default async function TemplatesPage({ searchParams }: PageProps<"/workspace/settings/templates">) {
  const membership = await requireMembership();
  const manage = can(membership.role, "templates.manage");
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("templates")
    .select("id, institution_id, doc_type, name, version, status, source_reference, definition, verified_at")
    .or(`institution_id.is.null,institution_id.eq.${membership.institutionId}`)
    .order("doc_type")
    .order("created_at", { ascending: false });

  const sp = await searchParams;
  const baseId = z.uuid().safeParse(sp.base);
  const base = baseId.success ? (rows ?? []).find((r) => r.id === baseId.data && r.status !== "retired") : undefined;
  const baseDef = base ? templateDefinitionSchema.safeParse(base.definition) : null;

  return (
    <div className="grid gap-6 max-w-3xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">Templates</h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Templates define a document&apos;s sections and table columns. Platform starters are generic structures, not official
          forms: adapt one to your institution&apos;s official template, cite it, and have a QA officer verify it. Tables with a
          purpose (assessment plan, CLO list, weekly plan) are checked automatically.
        </p>
      </div>

      <ul className="grid gap-3">
        {(rows ?? []).map((row) => {
          const def = templateDefinitionSchema.safeParse(row.definition);
          const own = row.institution_id !== null;
          return (
            <li key={row.id}>
              <Card variant="outlined" className="p-4 grid gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[16px] font-semibold text-[var(--md-sys-color-on-surface)]">{row.name} v{row.version}</p>
                  <span className="inline-flex h-7 items-center rounded-full px-3 text-[12px] font-medium bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
                    {documentTypeLabel(row.doc_type)}
                  </span>
                  <StatusChip variant={templateStatusVariant(row.status as TemplateStatus)} />
                  {!own && (
                    <span className="inline-flex h-7 items-center rounded-full px-3 text-[12px] font-medium bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)]">
                      platform
                    </span>
                  )}
                </div>
                <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">Source: {row.source_reference}</p>
                {def.success && (
                  <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                    Sections: {def.data.sections.map((s) => s.heading + (s.table ? " (table)" : "")).join(" · ")}
                  </p>
                )}
                {manage && (
                  <div className="flex flex-wrap items-start gap-2 pt-1">
                    {row.status !== "retired" && (
                      <Link
                        href={`/workspace/settings/templates?base=${row.id}#new-template`}
                        className="text-[14px] text-[var(--md-sys-color-primary)] hover:underline"
                      >
                        Adapt
                      </Link>
                    )}
                    {own && row.status === "draft_unverified" && (
                      <>
                        <ActionForm action={verifyTemplate} submitLabel="Verify" size="sm" confirmMessage="This matches our official form cited above.">
                          <input type="hidden" name="id" value={row.id} />
                        </ActionForm>
                        <ActionForm action={deleteDraftTemplate} submitLabel="Delete draft" size="sm" variant="ghost">
                          <input type="hidden" name="id" value={row.id} />
                        </ActionForm>
                      </>
                    )}
                    {own && row.status === "verified" && (
                      <ActionForm action={retireTemplate} submitLabel="Retire" size="sm" variant="ghost" confirmMessage="Retiring is permanent.">
                        <input type="hidden" name="id" value={row.id} />
                      </ActionForm>
                    )}
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>

      {manage && base && baseDef?.success && (
        <Card variant="outlined" className="p-6 grid gap-4" id="new-template">
          <div>
            <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">Adapt &ldquo;{base.name} v{base.version}&rdquo;</h2>
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">Rename sections and columns to match your official form. Structure and automatic checks are kept.</p>
          </div>
          <ActionForm action={createTemplate} submitLabel="Create draft template" ariaLabel="Adapt template">
            <input type="hidden" name="baseTemplateId" value={base.id} />
            <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
              <div className="grid gap-1.5">
                <label htmlFor="tpl-name" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Name</label>
                <input
                  id="tpl-name"
                  name="name"
                  required
                  defaultValue={base.name.replace(" (starter)", "")}
                  className="h-14 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] text-[var(--md-sys-color-on-surface)]"
                />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="tpl-version" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Version</label>
                <input
                  id="tpl-version"
                  name="version"
                  required
                  placeholder="1.0.0"
                  className="h-14 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)]"
                />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <label htmlFor="tpl-source" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Source reference</label>
                <textarea
                  id="tpl-source"
                  name="sourceReference"
                  required
                  minLength={5}
                  placeholder="Official form title, owner, version/date"
                  className="min-h-20 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 py-3 text-[16px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] resize-y"
                />
              </div>
            </div>
            {baseDef.data.sections.map((section, i) => (
              <fieldset key={i} className="grid gap-2 rounded-xl border border-[var(--md-sys-color-outline-variant)] p-4 mt-3">
                <legend className="px-1 text-[12px] text-[var(--md-sys-color-on-surface-variant)]">Section {i + 1}</legend>
                <label htmlFor={`s-${i}-heading`} className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Heading</label>
                <input
                  id={`s-${i}-heading`}
                  name={`s.${i}.heading`}
                  defaultValue={section.heading}
                  required
                  className="h-14 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] text-[var(--md-sys-color-on-surface)]"
                />
                <label htmlFor={`s-${i}-guidance`} className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Guidance</label>
                <textarea
                  id={`s-${i}-guidance`}
                  name={`s.${i}.guidance`}
                  defaultValue={section.guidance ?? ""}
                  className="min-h-14 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 py-3 text-[16px] text-[var(--md-sys-color-on-surface)] resize-y"
                />
                {section.table && (
                  <div className="grid gap-2 sm:grid-cols-3">
                    {section.table.columns.map((c, j) => (
                      <div key={c.key} className="grid gap-1">
                        <label htmlFor={`s-${i}-c-${j}`} className="text-[12px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Column &ldquo;{c.key}&rdquo;</label>
                        <input
                          id={`s-${i}-c-${j}`}
                          name={`s.${i}.c.${j}`}
                          defaultValue={c.label}
                          required
                          className="h-10 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-3 text-[14px] text-[var(--md-sys-color-on-surface)]"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </fieldset>
            ))}
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
