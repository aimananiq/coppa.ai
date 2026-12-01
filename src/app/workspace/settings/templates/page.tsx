import type { Metadata } from "next";
import { z } from "zod";
import Link from "next/link";
import { ActionForm } from "@/components/app/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createTemplate, deleteDraftTemplate, retireTemplate, verifyTemplate } from "@/lib/actions/templates";
import { requireMembership } from "@/lib/auth/dal";
import { documentTypeLabel } from "@/lib/documents/types";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";
import { templateDefinitionSchema } from "@/lib/templates/schema";

export const metadata: Metadata = { title: "Templates" };
const STATUS_VARIANT = { draft_unverified: "outline", verified: "default", retired: "secondary" } as const;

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
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">
        Templates define a document&apos;s sections and table columns. Platform starters are generic structures, not official
        forms: adapt one to your institution&apos;s official template, cite it, and have a QA officer verify it. Tables with a
        purpose (assessment plan, CLO list, weekly plan) are checked automatically.
      </p>
      <ul className="grid gap-3">
        {(rows ?? []).map((row) => {
          const def = templateDefinitionSchema.safeParse(row.definition);
          const own = row.institution_id !== null;
          return (
            <li key={row.id} className="rounded-2xl border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold">{row.name} v{row.version}</p>
                <Badge variant="secondary">{documentTypeLabel(row.doc_type)}</Badge>
                <Badge variant={STATUS_VARIANT[row.status]}>{row.status.replace("_", " ")}</Badge>
                {!own && <Badge variant="secondary">platform</Badge>}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">Source: {row.source_reference}</p>
              {def.success && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Sections: {def.data.sections.map((s) => s.heading + (s.table ? " (table)" : "")).join(" · ")}
                </p>
              )}
              {manage && (
                <div className="mt-3 flex flex-wrap items-start gap-2">
                  {row.status !== "retired" && (
                    <Link href={`/workspace/settings/templates?base=${row.id}#new-template`} className="text-sm text-primary hover:underline">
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
            </li>
          );
        })}
      </ul>

      {manage && base && baseDef?.success && (
        <Card id="new-template">
          <CardHeader>
            <CardTitle>Adapt “{base.name} v{base.version}”</CardTitle>
            <CardDescription>Rename sections and columns to match your official form. Structure and automatic checks are kept.</CardDescription>
          </CardHeader>
          <CardContent>
            <ActionForm action={createTemplate} submitLabel="Create draft template" ariaLabel="Adapt template">
              <input type="hidden" name="baseTemplateId" value={base.id} />
              <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
                <div className="grid gap-1.5">
                  <Label htmlFor="tpl-name">Name</Label>
                  <Input id="tpl-name" name="name" required defaultValue={base.name.replace(" (starter)", "")} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="tpl-version">Version</Label>
                  <Input id="tpl-version" name="version" required placeholder="1.0.0" />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="tpl-source">Source reference</Label>
                  <Textarea id="tpl-source" name="sourceReference" required minLength={5} placeholder="Official form title, owner, version/date" />
                </div>
              </div>
              {baseDef.data.sections.map((section, i) => (
                <fieldset key={i} className="grid gap-2 rounded-xl border p-3">
                  <legend className="px-1 text-xs text-muted-foreground">Section {i + 1}</legend>
                  <Label htmlFor={`s-${i}-heading`}>Heading</Label>
                  <Input id={`s-${i}-heading`} name={`s.${i}.heading`} defaultValue={section.heading} required />
                  <Label htmlFor={`s-${i}-guidance`}>Guidance</Label>
                  <Textarea id={`s-${i}-guidance`} name={`s.${i}.guidance`} defaultValue={section.guidance ?? ""} className="min-h-14" />
                  {section.table && (
                    <div className="grid gap-2 sm:grid-cols-3">
                      {section.table.columns.map((c, j) => (
                        <div key={c.key} className="grid gap-1">
                          <Label htmlFor={`s-${i}-c-${j}`} className="text-xs">Column “{c.key}”</Label>
                          <Input id={`s-${i}-c-${j}`} name={`s.${i}.c.${j}`} defaultValue={c.label} required />
                        </div>
                      ))}
                    </div>
                  )}
                </fieldset>
              ))}
            </ActionForm>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
