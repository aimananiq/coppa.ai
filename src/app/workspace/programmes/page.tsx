import Link from "next/link";
import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createCourse, createProgramme } from "@/lib/actions/academic";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Curriculum" };

export default async function ProgrammesPage() {
  const membership = await requireMembership();
  const canWrite = can(membership.role, "academic_structure.write");
  const supabase = await createClient();
  const [{ data: programmes }, { data: courses }] = await Promise.all([
    supabase
      .from("programmes")
      .select("id, code, name, level, programme_outcomes(count), courses(count)")
      .eq("institution_id", membership.institutionId)
      .order("code"),
    supabase
      .from("courses")
      .select("id, code, name, credits, programme:programmes(code)")
      .eq("institution_id", membership.institutionId)
      .order("code"),
  ]);

  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Curriculum</h1>
        <p className="text-sm text-muted-foreground">Programmes, programme learning outcomes (PLOs) and courses.</p>
      </header>

      <section aria-labelledby="programmes-heading" className="grid gap-3">
        <h2 id="programmes-heading" className="font-semibold">Programmes</h2>
        {programmes && programmes.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {programmes.map((p) => (
              <li key={p.id}>
                <Link href={`/workspace/programmes/${p.id}`} className="block h-full rounded-2xl border bg-card p-4 hover:border-primary/40">
                  <p className="text-xs font-medium text-primary">{p.code}</p>
                  <p className="font-semibold">{p.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {p.level ? `${p.level} · ` : ""}
                    {p.programme_outcomes[0]?.count ?? 0} PLOs · {p.courses[0]?.count ?? 0} courses
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No programmes yet.</p>
        )}
        {canWrite && (
          <Card>
            <CardHeader>
              <CardTitle>Add programme</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={createProgramme} submitLabel="Add programme" ariaLabel="Add programme">
                <div className="grid gap-3 sm:grid-cols-[10rem_1fr_12rem]">
                  <div className="grid gap-1.5">
                    <Label htmlFor="programme-code">Code</Label>
                    <Input id="programme-code" name="code" required maxLength={20} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="programme-name">Name</Label>
                    <Input id="programme-name" name="name" required maxLength={200} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="programme-level">Level (optional)</Label>
                    <Input id="programme-level" name="level" maxLength={60} placeholder="e.g. Bachelor" />
                  </div>
                </div>
              </ActionForm>
            </CardContent>
          </Card>
        )}
      </section>

      <section aria-labelledby="courses-heading" className="grid gap-3">
        <h2 id="courses-heading" className="font-semibold">Courses</h2>
        {courses && courses.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Code</th>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Credits</th>
                  <th className="px-4 py-2 font-medium">Programme</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {courses.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2">
                      <Link href={`/workspace/courses/${c.id}`} className="font-medium hover:underline">{c.code}</Link>
                    </td>
                    <td className="px-4 py-2">{c.name}</td>
                    <td className="px-4 py-2">{c.credits ?? "—"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{c.programme?.code ?? "Unassigned"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No courses yet.</p>
        )}
        {canWrite && (
          <Card>
            <CardHeader>
              <CardTitle>Add course</CardTitle>
              <CardDescription>Assign a programme to enable CLO–PLO mapping.</CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm action={createCourse} submitLabel="Add course" ariaLabel="Add course">
                <div className="grid gap-3 sm:grid-cols-[10rem_1fr_7rem_12rem]">
                  <div className="grid gap-1.5">
                    <Label htmlFor="course-code">Code</Label>
                    <Input id="course-code" name="code" required maxLength={20} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="course-name">Name</Label>
                    <Input id="course-name" name="name" required maxLength={200} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="course-credits">Credits</Label>
                    <Input id="course-credits" name="credits" type="number" min={0.5} step={0.5} max={60} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="course-programme">Programme</Label>
                    <select id="course-programme" name="programmeId" className="h-8 rounded-lg border bg-background px-2 text-sm">
                      <option value="">Unassigned</option>
                      {(programmes ?? []).map((p) => (
                        <option key={p.id} value={p.id}>{p.code}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </ActionForm>
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  );
}
