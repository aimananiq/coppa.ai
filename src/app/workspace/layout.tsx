import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Sidebar } from "@/components/app/sidebar";
import { SetupNotice } from "@/components/app/setup-notice";
import { ACTIVE_INSTITUTION_COOKIE, getCurrentUser, listMemberships } from "@/lib/auth/dal";
import { isSupabaseConfigured } from "@/lib/env";
import { getLocale } from "@/lib/i18n/server";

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
  const memberships = await listMemberships();
  if (memberships.length === 0) {
    // Onboarding renders without the sidebar.
    return <main className="flex flex-1 flex-col">{children}</main>;
  }
  const preferred = (await cookies()).get(ACTIVE_INSTITUTION_COOKIE)?.value;
  const active = memberships.find((m) => m.institutionId === preferred) ?? memberships[0]!;
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <Sidebar user={user} active={active} memberships={memberships} locale={await getLocale()} />
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
