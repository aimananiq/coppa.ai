import Link from "next/link";
import { connection } from "next/server";
import { Icon } from "@/components/m3/icon";
import { Logo } from "@/components/app/logo";
import { NavLink } from "@/components/app/nav-link";
import { requireUser } from "@/lib/auth/dal";

/** Account pages live outside the workspace gate so they stay reachable when policy requires setup. */
export default async function AccountLayout({ children }: LayoutProps<"/account">) {
  await connection();
  await requireUser(); // includes the aal2 check for enrolled users
  return (
    <main className="mx-auto grid w-full max-w-3xl gap-6 p-4 sm:p-8">
      <div className="flex items-center justify-between gap-4">
        <Logo href="/workspace" />
        <Link href="/workspace" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <Icon name="arrow_back" size={18} aria-hidden /> Back to workspace
        </Link>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Your account</h1>
      <nav aria-label="Account" className="flex flex-wrap gap-1">
        <NavLink href="/account/security">Security</NavLink>
        <NavLink href="/account/privacy">Your data</NavLink>
      </nav>
      {children}
    </main>
  );
}
