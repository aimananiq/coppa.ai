import "server-only";
import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { createCourse, createProgramme } from "@/lib/actions/academic";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";
import { TextField, Button } from "@/components/m3";
import { ProgrammesList } from "@/components/programmes/programmes-list";

export const metadata: Metadata = { title: "Curriculum" };

export default async function ProgrammesPage() {
  const membership = await requireMembership();
  const canWrite = can(membership.role, "academic_structure.write");
  const supabase = await createClient();

  const [{ data: programmesRaw }, { data: courses }] = await Promise.all([
    supabase
      .from("programmes")
      .select("id, code, name, level, courses(id, code, name, credits)")
      .eq("institution_id", membership.institutionId)
      .order("code"),
    supabase
      .from("courses")
      .select("id, code, name, credits, programme:programmes(code)")
      .eq("institution_id", membership.institutionId)
      .order("code"),
  ]);

  // Map programmes, averageScore is null (no direct join available without a view)
  const programmes = (programmesRaw ?? []).map((p) => {
    type CourseRow = { id: string; code: string; name: string; credits: number | null };
    const courseList = (p.courses as CourseRow[]).map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      credits: c.credits,
    }));

    return {
      id: p.id,
      code: p.code,
      name: p.name,
      level: p.level,
      courseList,
      averageScore: null as number | null,
    };
  });

  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-8">
      <header>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          Programmes &amp; Courses
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)] mt-1">
          Programmes, programme learning outcomes (PLOs) and courses.
        </p>
      </header>

      <section aria-labelledby="programmes-heading" className="grid gap-3">
        <h2
          id="programmes-heading"
          className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Programmes
        </h2>

        <ProgrammesList programmes={programmes} />

        {canWrite && (
          <div className="rounded-[12px] border border-[var(--md-sys-color-outline-variant)] p-6 grid gap-4 bg-[var(--md-sys-color-surface-container-lowest)]">
            <p className="text-[16px] leading-[24px] font-medium text-[var(--md-sys-color-on-surface)]">
              Add programme
            </p>
            <ActionForm action={createProgramme} submitLabel="Add programme" ariaLabel="Add programme">
              <div className="grid gap-3 sm:grid-cols-[10rem_1fr_12rem]">
                <TextField label="Code" name="code" required maxLength={20} />
                <TextField label="Name" name="name" required maxLength={200} />
                <TextField label="Level (optional)" name="level" maxLength={60} placeholder="e.g. Bachelor" />
              </div>
            </ActionForm>
          </div>
        )}
      </section>

      <section aria-labelledby="courses-heading" className="grid gap-3">
        <h2
          id="courses-heading"
          className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          Courses
        </h2>

        {courses && courses.length > 0 ? (
          <div className="rounded-[12px] border border-[var(--md-sys-color-outline-variant)] overflow-hidden">
            <table className="w-full text-[14px] leading-[20px]">
              <thead className="border-b bg-[var(--md-sys-color-surface-container)] text-left text-[var(--md-sys-color-on-surface-variant)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Code</th>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Credits</th>
                  <th className="px-4 py-3 font-medium">Programme</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--md-sys-color-outline-variant)]">
                {courses.map((c) => (
                  <tr key={c.id} className="hover:bg-[var(--md-sys-color-surface-container-high)] transition-colors">
                    <td className="px-4 py-3">
                      <a
                        href={`/workspace/courses/${c.id}`}
                        className="font-medium text-[var(--md-sys-color-primary)] hover:underline"
                      >
                        {c.code}
                      </a>
                    </td>
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface)]">{c.name}</td>
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)]">{c.credits ?? "—"}</td>
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)]">
                      {c.programme?.code ?? "Unassigned"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">No courses yet.</p>
        )}

        {canWrite && (
          <div className="rounded-[12px] border border-[var(--md-sys-color-outline-variant)] p-6 grid gap-4 bg-[var(--md-sys-color-surface-container-lowest)]">
            <div>
              <p className="text-[16px] leading-[24px] font-medium text-[var(--md-sys-color-on-surface)]">
                Add course
              </p>
              <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
                Assign a programme to enable CLO–PLO mapping.
              </p>
            </div>
            <ActionForm action={createCourse} submitLabel="Add course" ariaLabel="Add course">
              <div className="grid gap-3 sm:grid-cols-[10rem_1fr_7rem_12rem]">
                <TextField label="Code" name="code" required maxLength={20} />
                <TextField label="Name" name="name" required maxLength={200} />
                <TextField label="Credits" name="credits" type="number" min={0.5} step={0.5} max={60} />
                <div className="grid gap-1.5">
                  <label
                    className="text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]"
                    htmlFor="course-programme"
                  >
                    Programme
                  </label>
                  <select
                    id="course-programme"
                    name="programmeId"
                    className="h-14 rounded-[4px] border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] text-[var(--md-sys-color-on-surface)] focus:outline-none focus:border-2 focus:border-[var(--md-sys-color-primary)]"
                  >
                    <option value="">Unassigned</option>
                    {(programmesRaw ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </ActionForm>
          </div>
        )}
      </section>
    </div>
  );
}
