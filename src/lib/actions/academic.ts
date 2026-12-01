"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { actionContext, dbErrorMessage, forbidden, type ActionResult } from "./context";

const uuid = z.uuid();
const code = (prefix: "PLO" | "CLO") =>
  z.string().trim().toUpperCase().regex(new RegExp(`^${prefix}\\d{1,3}$`), `Use the form ${prefix}1, ${prefix}2, …`);

function fail(error: string): ActionResult {
  return { ok: false, error };
}

async function guarded(run: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await run();
  } catch (err) {
    const denied = forbidden(err);
    if (denied) return denied;
    throw err;
  }
}

/** Defence in depth for F3: the parent must belong to the caller's institution (also enforced by composite FKs). */
async function ownsRow(
  supabase: Awaited<ReturnType<typeof actionContext>>["supabase"],
  table: "programmes" | "courses",
  id: string,
  institutionId: string,
): Promise<boolean> {
  const { data } = await supabase.from(table).select("id").eq("id", id).eq("institution_id", institutionId).maybeSingle();
  return Boolean(data);
}

// ---------------------------------------------------------------------------
// Programmes
// ---------------------------------------------------------------------------
const programmeSchema = z.object({
  code: z.string().trim().toUpperCase().min(2, "Code is required").max(20),
  name: z.string().trim().min(2, "Name is required").max(200),
  level: z.string().trim().max(60).optional().transform((v) => v || null),
});

export async function createProgramme(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("academic_structure.write");
    const parsed = programmeSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return fail(parsed.error.issues[0]!.message);
    const { data, error } = await supabase
      .from("programmes")
      .insert({ ...parsed.data, institution_id: membership.institutionId })
      .select("id")
      .single();
    if (error || !data) return fail(dbErrorMessage(error, "Could not create programme."));
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "programme.create", entityType: "programme", entityId: data.id });
    revalidatePath("/workspace/programmes");
    return { ok: true, message: `Programme ${parsed.data.code} created.` };
  });
}

export async function deleteProgramme(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("academic_structure.write");
    const id = uuid.safeParse(fd.get("id"));
    if (!id.success) return fail("Invalid programme.");
    const { error, count } = await supabase
      .from("programmes")
      .delete({ count: "exact" })
      .eq("id", id.data)
      .eq("institution_id", membership.institutionId);
    if (error || count === 0) return fail(dbErrorMessage(error, "Could not delete programme."));
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "programme.delete", entityType: "programme", entityId: id.data });
    revalidatePath("/workspace/programmes");
    redirect("/workspace/programmes");
  });
}

// ---------------------------------------------------------------------------
// Programme learning outcomes (PLOs)
// ---------------------------------------------------------------------------
const ploSchema = z.object({
  programmeId: uuid,
  code: code("PLO"),
  statement: z.string().trim().min(10, "Statement must be at least 10 characters").max(1000),
  domain: z.string().trim().max(120).optional().transform((v) => v || null),
});

export async function createPlo(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership } = await actionContext("academic_structure.write");
    const parsed = ploSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return fail(parsed.error.issues[0]!.message);
    if (!(await ownsRow(supabase, "programmes", parsed.data.programmeId, membership.institutionId))) return fail("Programme not found.");
    const { error } = await supabase.from("programme_outcomes").insert({
      institution_id: membership.institutionId,
      programme_id: parsed.data.programmeId,
      code: parsed.data.code,
      statement: parsed.data.statement,
      domain: parsed.data.domain,
    });
    if (error) return fail(dbErrorMessage(error, "Could not add PLO."));
    revalidatePath(`/workspace/programmes/${parsed.data.programmeId}`);
    return { ok: true, message: `${parsed.data.code} added.` };
  });
}

const updateOutcomeSchema = z.object({
  id: uuid,
  statement: z.string().trim().min(10, "Statement must be at least 10 characters").max(1000),
});

export async function updatePlo(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership } = await actionContext("academic_structure.write");
    const parsed = updateOutcomeSchema.extend({ domain: z.string().trim().max(120).optional().transform((v) => v || null) }).safeParse(Object.fromEntries(fd));
    if (!parsed.success) return fail(parsed.error.issues[0]!.message);
    const { data, error } = await supabase
      .from("programme_outcomes")
      .update({ statement: parsed.data.statement, domain: parsed.data.domain })
      .eq("id", parsed.data.id)
      .eq("institution_id", membership.institutionId)
      .select("programme_id")
      .single();
    if (error || !data) return fail(dbErrorMessage(error, "Could not update PLO."));
    revalidatePath(`/workspace/programmes/${data.programme_id}`);
    return { ok: true, message: "Saved." };
  });
}

export async function deletePlo(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership } = await actionContext("academic_structure.write");
    const id = uuid.safeParse(fd.get("id"));
    if (!id.success) return fail("Invalid PLO.");
    const { data, error } = await supabase
      .from("programme_outcomes")
      .delete()
      .eq("id", id.data)
      .eq("institution_id", membership.institutionId)
      .select("programme_id")
      .single();
    if (error || !data) return fail(dbErrorMessage(error, "Could not delete PLO."));
    revalidatePath(`/workspace/programmes/${data.programme_id}`);
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// Courses
// ---------------------------------------------------------------------------
const courseSchema = z.object({
  code: z.string().trim().toUpperCase().min(2, "Code is required").max(20),
  name: z.string().trim().min(2, "Name is required").max(200),
  credits: z.union([z.literal("").transform(() => null), z.coerce.number().positive("Credits must be positive").max(60)]).optional(),
  programmeId: z.union([z.literal("").transform(() => null), uuid]).optional(),
});

export async function createCourse(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("academic_structure.write");
    const parsed = courseSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return fail(parsed.error.issues[0]!.message);
    if (parsed.data.programmeId && !(await ownsRow(supabase, "programmes", parsed.data.programmeId, membership.institutionId))) {
      return fail("Programme not found.");
    }
    const { data, error } = await supabase
      .from("courses")
      .insert({
        institution_id: membership.institutionId,
        code: parsed.data.code,
        name: parsed.data.name,
        credits: parsed.data.credits ?? null,
        programme_id: parsed.data.programmeId ?? null,
      })
      .select("id")
      .single();
    if (error || !data) return fail(dbErrorMessage(error, "Could not create course."));
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "course.create", entityType: "course", entityId: data.id });
    if (parsed.data.programmeId) revalidatePath(`/workspace/programmes/${parsed.data.programmeId}`);
    revalidatePath("/workspace/programmes");
    return { ok: true, message: `Course ${parsed.data.code} created.` };
  });
}

export async function deleteCourse(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("academic_structure.write");
    const id = uuid.safeParse(fd.get("id"));
    if (!id.success) return fail("Invalid course.");
    const { data, error } = await supabase
      .from("courses")
      .delete()
      .eq("id", id.data)
      .eq("institution_id", membership.institutionId)
      .select("programme_id")
      .single();
    if (error || !data) return fail(dbErrorMessage(error, "Could not delete course."));
    await audit({ institutionId: membership.institutionId, actorId: user.id, action: "course.delete", entityType: "course", entityId: id.data });
    if (data.programme_id) revalidatePath(`/workspace/programmes/${data.programme_id}`);
    revalidatePath("/workspace/programmes");
    redirect("/workspace/programmes");
  });
}

// ---------------------------------------------------------------------------
// Course learning outcomes (CLOs)
// ---------------------------------------------------------------------------
const cloSchema = z.object({
  courseId: uuid,
  code: code("CLO"),
  statement: z.string().trim().min(10, "Statement must be at least 10 characters").max(1000),
  taxonomyLevel: z.string().trim().max(10).optional().transform((v) => v || null),
});

export async function createClo(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership } = await actionContext("academic_structure.write");
    const parsed = cloSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return fail(parsed.error.issues[0]!.message);
    if (!(await ownsRow(supabase, "courses", parsed.data.courseId, membership.institutionId))) return fail("Course not found.");
    const { error } = await supabase.from("course_outcomes").insert({
      institution_id: membership.institutionId,
      course_id: parsed.data.courseId,
      code: parsed.data.code,
      statement: parsed.data.statement,
      taxonomy_level: parsed.data.taxonomyLevel,
    });
    if (error) return fail(dbErrorMessage(error, "Could not add CLO."));
    revalidatePath(`/workspace/courses/${parsed.data.courseId}`);
    return { ok: true, message: `${parsed.data.code} added.` };
  });
}

export async function updateClo(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership } = await actionContext("academic_structure.write");
    const parsed = updateOutcomeSchema
      .extend({ taxonomyLevel: z.string().trim().max(10).optional().transform((v) => v || null) })
      .safeParse(Object.fromEntries(fd));
    if (!parsed.success) return fail(parsed.error.issues[0]!.message);
    const { data, error } = await supabase
      .from("course_outcomes")
      .update({ statement: parsed.data.statement, taxonomy_level: parsed.data.taxonomyLevel })
      .eq("id", parsed.data.id)
      .eq("institution_id", membership.institutionId)
      .select("course_id")
      .single();
    if (error || !data) return fail(dbErrorMessage(error, "Could not update CLO."));
    revalidatePath(`/workspace/courses/${data.course_id}`);
    return { ok: true, message: "Saved." };
  });
}

export async function deleteClo(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership } = await actionContext("academic_structure.write");
    const id = uuid.safeParse(fd.get("id"));
    if (!id.success) return fail("Invalid CLO.");
    const { data, error } = await supabase
      .from("course_outcomes")
      .delete()
      .eq("id", id.data)
      .eq("institution_id", membership.institutionId)
      .select("course_id")
      .single();
    if (error || !data) return fail(dbErrorMessage(error, "Could not delete CLO."));
    revalidatePath(`/workspace/courses/${data.course_id}`);
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// CLO–PLO mapping (replace the course's full matrix atomically from the form)
// ---------------------------------------------------------------------------
export async function saveMappings(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const { supabase, membership, user } = await actionContext("academic_structure.write");
    const courseId = uuid.safeParse(fd.get("courseId"));
    if (!courseId.success) return fail("Invalid course.");

    const { data: course } = await supabase
      .from("courses")
      .select("id, programme_id")
      .eq("id", courseId.data)
      .eq("institution_id", membership.institutionId)
      .single();
    if (!course) return fail("Course not found.");

    const pairs = fd.getAll("map").flatMap((value) => {
      const [clo, plo] = String(value).split(":");
      return uuid.safeParse(clo).success && uuid.safeParse(plo).success ? [{ clo, plo }] : [];
    });
    // The function only accepts pairs from this course and its programme, atomically.
    const { data: saved, error } = await supabase.rpc("replace_course_mappings", { p_course: course.id, p_pairs: pairs });
    if (error) return fail(dbErrorMessage(error, "Could not save mappings."));

    await audit({
      institutionId: membership.institutionId,
      actorId: user.id,
      action: "mapping.save",
      entityType: "course",
      entityId: course.id,
      details: { pairs: saved ?? 0 },
    });
    revalidatePath(`/workspace/courses/${course.id}`);
    if (course.programme_id) revalidatePath(`/workspace/programmes/${course.programme_id}`);
    return { ok: true, message: `Saved ${saved ?? 0} mapping${saved === 1 ? "" : "s"}.` };
  });
}
