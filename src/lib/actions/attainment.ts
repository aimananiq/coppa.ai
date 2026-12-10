"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { loadOfferingAttainment } from "@/lib/attainment/load.server";
import type { PmNode } from "@/lib/export/model";
import type { Json } from "@/lib/supabase/database.types";
import { actionContext, dbErrorMessage, forbidden, type ActionResult } from "./context";

const text = (v: string): PmNode[] => (v ? [{ type: "text", text: v }] : []);
const p = (v = ""): PmNode => ({ type: "paragraph", content: text(v) });
const cell = (type: string, v: string): PmNode => ({ type, content: [p(v)] });
const table = (header: string[], rows: string[][]): PmNode => ({
  type: "table",
  content: [
    { type: "tableRow", content: header.map((h) => cell("tableHeader", h)) },
    ...rows.map((r) => ({ type: "tableRow", content: r.map((v) => cell("tableCell", v)) })),
  ],
});

/** Create a CQI report document pre-filled with the offering's attainment FACTS; analysis is left to people/Hermes QA. */
export async function createCqiReport(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const { supabase, membership, user } = await actionContext("documents.create");
    const id = z.uuid().safeParse(fd.get("offeringId"));
    if (!id.success) return { ok: false, error: "Invalid offering." };
    const a = await loadOfferingAttainment(supabase, membership.institutionId, id.data);
    if (!a) return { ok: false, error: "Offering not found." };
    const r = a.active.ruleset.rules;
    const pct = (v: number | null) => (v === null ? "n/a" : `${v}%`);
    const title = `CQI report — ${a.course.code} ${a.offering.session}`;
    const content: PmNode = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: text(title) },
        { type: "heading", attrs: { level: 2 }, content: text("Attainment data") },
        p(`${a.offering.students} students. Ruleset ${a.active.ruleset.key}@${a.active.ruleset.version} (${a.active.ruleset.status.replace("_", " ")}). Threshold ${r.cloAttainmentThresholdPercent ?? "[TO VERIFY]"}; target ${r.cloTargetPercent ?? "[TO VERIFY]"}.`),
        table(
          ["CLO", "Assessed", "Mean", "Attained", "Status"],
          a.clos.map((c) => [c.code, String(c.assessed), pct(c.mean), pct(c.rate), c.status.replace(/_/g, " ")]),
        ),
        ...(a.plos.length
          ? [table(["PLO", "From CLOs", "Attained", "Status"], a.plos.map((x) => [x.code, x.from.join(", ") || "—", pct(x.rate), x.status.replace(/_/g, " ")]))]
          : []),
        { type: "heading", attrs: { level: 2 }, content: text("Findings") },
        { type: "blockquote", content: [p("Which outcomes were not met, and by how much? Compare with previous sessions where available.")] },
        p(),
        { type: "heading", attrs: { level: 2 }, content: text("Root-cause analysis") },
        { type: "blockquote", content: [p("Possible causes: teaching approach, assessment design, student preparation, resources. Support with evidence.")] },
        p(),
        { type: "heading", attrs: { level: 2 }, content: text("Improvement actions") },
        table(["Action", "Owner", "Timeline", "Success measure"], [["", "", "", ""]]),
        { type: "heading", attrs: { level: 2 }, content: text("Follow-up of previous actions") },
        p(),
      ],
    };

    const { data: doc, error } = await supabase
      .from("documents")
      .insert({ institution_id: membership.institutionId, doc_type: "qa_review", title, created_by: user.id, course_id: a.course.id })
      .select("id")
      .single();
    if (error || !doc) return { ok: false, error: dbErrorMessage(error, "Could not create the report.") };
    const { error: vError } = await supabase.from("document_versions").insert({
      document_id: doc.id,
      institution_id: membership.institutionId,
      version: 1,
      content: content as unknown as NonNullable<Json>,
      created_by: user.id,
    });
    if (vError) return { ok: false, error: "Report created but its content failed to save." };
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "cqi.create", entityType: "document", entityId: doc.id, details: { offering: a.offering.id } });
    redirect(`/workspace/documents/${doc.id}`);
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return denied;
    throw err;
  }
}

export async function deleteOffering(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const { supabase, membership, user } = await actionContext("documents.approve");
    const id = z.uuid().safeParse(fd.get("offeringId"));
    if (!id.success) return { ok: false, error: "Invalid offering." };
    const { data, error } = await supabase
      .from("course_offerings")
      .delete()
      .eq("id", id.data)
      .eq("institution_id", membership.institutionId)
      .select("course_id")
      .maybeSingle();
    if (error || !data) return { ok: false, error: dbErrorMessage(error, "Could not delete these results.") };
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "attainment.delete", entityType: "course_offering", entityId: id.data });
    revalidatePath(`/workspace/courses/${data.course_id}`);
    redirect(`/workspace/courses/${data.course_id}`);
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return denied;
    throw err;
  }
}
