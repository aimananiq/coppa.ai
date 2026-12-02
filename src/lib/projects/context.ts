import { z } from "zod";
import { singleLine } from "./sanitize";

/** Strings from documents or models are single-line data: control/line-break characters are flattened (AP-H1). */
const str = (max: number) => z.string().transform(singleLine).pipe(z.string().max(max));
const codeStr = (max: number) => z.string().transform(singleLine).pipe(z.string().min(2).max(max));
const short = str(300);
const text = str(3000);

/** Structured academic context of a project: the source of truth for agents (not the chat history). */
export const academicContextSchema = z
  .object({
    institution: short.optional(),
    faculty: short.optional(),
    department: short.optional(),
    programme: z.object({ name: short.optional(), code: str(40).optional(), mqfLevel: str(40).optional() }).partial().optional(),
    course: z
      .object({
        name: short.optional(),
        code: str(40).optional(),
        credits: z.number().positive().max(60).optional(),
        semester: str(60).optional(),
        deliveryMode: str(60).optional(),
      })
      .partial()
      .optional(),
    synopsis: text.optional(),
    objectives: z.array(short).max(20).optional(),
    clos: z.array(z.object({ code: codeStr(12), statement: text, bloom: str(30).optional(), plos: z.array(str(12)).max(20).default([]) })).max(30).optional(),
    plos: z.array(z.object({ code: codeStr(12), statement: text })).max(40).optional(),
    topics: z.array(z.object({ week: z.union([str(30), z.number()]).optional(), title: short, subtopics: z.array(short).max(20).optional(), clos: z.array(str(12)).max(20).optional(), hours: z.number().min(0).max(500).optional() })).max(80).optional(),
    teachingMethods: z.array(short).max(30).optional(),
    assessments: z.array(z.object({ name: short, type: str(60).optional(), weightPercent: z.number().min(0).max(100).optional(), clos: z.array(str(12)).max(20).optional() })).max(40).optional(),
    slt: z.object({ activities: z.array(z.object({ name: short, hours: z.number().min(0).max(2000) })).max(40).optional(), totalHours: z.number().min(0).max(5000).optional() }).partial().optional(),
    references: z.array(str(400)).max(60).optional(),
    preferences: z.array(short).max(30).optional(),
    decisions: z.array(z.object({ decision: text, rationale: str(1000).optional(), at: str(40).optional() })).max(80).optional(),
    notes: z.array(text).max(40).optional(),
    /** Where each top-level field came from, e.g. { clos: "Table 4.xlsx / sheet CLO" }. */
    sources: z.record(z.string().max(40), str(240)).optional(),
  })
  .strict();
export type AcademicContext = z.infer<typeof academicContextSchema>;
export const academicContextPatchSchema = academicContextSchema;

const OBJECT_KEYS = ["programme", "course", "slt"] as const;

/** Merge a patch: objects merge one level deep, arrays replace (except `decisions`, which append), `sources` merges. */
export function mergeContext(current: AcademicContext, patch: AcademicContext): AcademicContext {
  const next: Record<string, unknown> = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if ((OBJECT_KEYS as readonly string[]).includes(key) || key === "sources") {
      next[key] = { ...((current as Record<string, unknown>)[key] as object | undefined), ...(value as object) };
    } else if (key === "decisions") {
      next[key] = [...(current.decisions ?? []), ...(patch.decisions ?? [])].slice(-80);
    } else {
      next[key] = value;
    }
  }
  return academicContextSchema.parse(next);
}

/** Compact, factual summary for prompts and the UI. */
export function summariseContext(c: AcademicContext): string {
  const lines: string[] = [];
  const course = c.course;
  if (course?.name || course?.code) lines.push(`Course: ${[course.code, course.name].filter(Boolean).join(" — ")}${course.credits ? `, ${course.credits} credits` : ""}${course.semester ? `, ${course.semester}` : ""}${course.deliveryMode ? `, ${course.deliveryMode}` : ""}`);
  const p = c.programme;
  if (p?.name || p?.code) lines.push(`Programme: ${[p.code, p.name].filter(Boolean).join(" — ")}${p.mqfLevel ? ` (MQF ${p.mqfLevel})` : ""}`);
  if (c.institution || c.faculty || c.department) lines.push(`Institution: ${[c.institution, c.faculty, c.department].filter(Boolean).join(" / ")}`);
  if (c.synopsis) lines.push(`Synopsis: ${c.synopsis.slice(0, 300)}${c.synopsis.length > 300 ? "…" : ""}`);
  if (c.clos?.length) lines.push(`CLOs (${c.clos.length}): ${c.clos.map((x) => `${x.code}${x.bloom ? `[${x.bloom}]` : ""}→${x.plos.join("/") || "unmapped"}`).join(", ")}`);
  if (c.plos?.length) lines.push(`PLOs: ${c.plos.length} recorded`);
  if (c.topics?.length) lines.push(`Topics: ${c.topics.length} (${c.topics.slice(0, 4).map((t) => t.title).join("; ")}${c.topics.length > 4 ? "…" : ""})`);
  if (c.assessments?.length) lines.push(`Assessments: ${c.assessments.map((a) => `${a.name}${a.weightPercent !== undefined ? ` ${a.weightPercent}%` : ""}`).join(", ")}`);
  if (c.slt?.activities?.length) lines.push(`SLT: ${c.slt.activities.length} activities${c.slt.totalHours !== undefined ? `, ${c.slt.totalHours} h total` : ""}`);
  if (c.references?.length) lines.push(`References: ${c.references.length}`);
  if (c.decisions?.length) lines.push(`Recorded decisions: ${c.decisions.length}`);
  return lines.join("\n");
}
