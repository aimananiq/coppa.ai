import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { AppShell } from "@/components/layout/app-shell";
import { SetupNotice } from "@/components/app/setup-notice";
import { ACTIVE_INSTITUTION_COOKIE, getAssurance, getCurrentUser, listMemberships, mfaSetupRequired } from "@/lib/auth/dal";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { RecentCoursefile, NavUser } from "@/components/layout/app-shell";

/** Platform admin emails — must match admin/layout.tsx */
const PLATFORM_ADMINS = new Set([
  "emanbukhori@gmail.com",
  "em4nbukhori@gmail.com",
  "aimanhazazun@innovative.edu.my",
]);

function getInitials(fullName: string | null | undefined, email: string): string {
  if (fullName) {
    const words = fullName.trim().split(/\s+/);
    if (words.length === 1) return (words[0]?.[0] ?? "?").toUpperCase();
    return ((words[0]?.[0] ?? "") + (words[words.length - 1]?.[0] ?? "")).toUpperCase();
  }
  return (email[0] ?? "?").toUpperCase();
}

export default async function WorkspaceLayout({ children }: LayoutProps<"/workspace">) {
  // Always render per request: every workspace page is session- and tenant-scoped.
  await connection();
  if (!isSupabaseConfigured()) {
    return (
      <main className="mx-auto max-w-xl p-8">
        <SetupNotice />
      </main>
    );
  }
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const assurance = await getAssurance();
  if (assurance.next === "aal2" && assurance.current !== "aal2") redirect("/mfa");
  const memberships = await listMemberships();
  if (memberships.length === 0) {
    // Onboarding renders without the sidebar.
    return <main className="flex flex-1 flex-col">{children}</main>;
  }
  const preferred = (await cookies()).get(ACTIVE_INSTITUTION_COOKIE)?.value;
  const active = memberships.find((m) => m.institutionId === preferred) ?? memberships[0]!;
  // Institution policy: owners/admins must set up and use 2FA before anything else.
  // The setup page lives outside this layout (/account/security), so this never loops.
  if (await mfaSetupRequired(active)) redirect("/account/security?required=1");

  // Build nav user info
  const email = user.email ?? "";
  const navUser: NavUser = {
    name: user.fullName ?? email,
    email,
    initials: getInitials(user.fullName, email),
  };

  // Fetch recent coursefiles for sidebar (best-effort, non-blocking)
  let recent: RecentCoursefile[] = [];
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("generation_events" as never)
      .select("id, course_code, course_name, avg_quality_score" as never)
      .eq("institution_id" as never, active.institutionId)
      .eq("status" as never, "completed")
      .order("started_at" as never, { ascending: false })
      .limit(3) as unknown as { data: Array<{ id: string; course_code: string | null; course_name: string | null; avg_quality_score: number | null }> | null };
    if (data) {
      recent = data.map((g) => {
        const rawScore = g.avg_quality_score;
        const score = rawScore != null
          ? (rawScore > 1 ? Math.round(rawScore) : Math.round(rawScore * 100))
          : 0;
        return {
          id: g.id,
          title: g.course_code ?? "Unknown",
          score,
          href: `/workspace/coursefiles/${g.id}`,
        };
      });
    }
  } catch {
    // Non-critical — sidebar works without recent coursefiles
  }

  // Lazy subscription expiry check — downgrades expired non-renewing subscriptions to free
  try {
    const supabaseForExpiry = await createClient();
    const { checkAndExpire } = await import("@/lib/payment/subscriptions");
    await checkAndExpire(supabaseForExpiry, active.institutionId);
  } catch {
    // Non-critical — expiry checked on next request
  }

  return (
    <AppShell user={navUser} recent={recent} isSystemAdmin={PLATFORM_ADMINS.has(email)}>
      {children}
    </AppShell>
  );
}
