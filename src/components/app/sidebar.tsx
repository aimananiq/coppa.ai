import Link from "next/link";
import { BookOpen, FileText, LayoutDashboard, LogOut, Plus, Settings } from "lucide-react";
import { Logo } from "@/components/app/logo";
import { InstitutionSwitcher } from "@/components/app/institution-switcher";
import { NavLink } from "@/components/app/nav-link";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/actions/auth";
import { listAgents } from "@/lib/agents/registry";
import type { ActiveMembership, SessionUser } from "@/lib/auth/dal";
import { ROLE_LABELS } from "@/lib/rbac/roles";

export function Sidebar({
  user,
  active,
  memberships,
}: {
  user: SessionUser;
  active: ActiveMembership;
  memberships: ActiveMembership[];
}) {
  return (
    <aside className="flex w-full flex-col gap-6 border-b bg-sidebar p-4 text-sidebar-foreground md:sticky md:top-0 md:h-dvh md:w-72 md:border-r md:border-b-0">
      <Logo href="/workspace" />
      <div className="grid gap-2">
        <InstitutionSwitcher memberships={memberships} activeId={active.institutionId} />
        <div className="flex items-center justify-between text-xs">
          <Badge variant="secondary">{ROLE_LABELS[active.role]}</Badge>
          <Link href="/workspace/onboarding" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
            <Plus className="size-3" aria-hidden /> New institution
          </Link>
        </div>
      </div>

      <nav className="grid gap-1" aria-label="Workspace">
        <NavLink href="/workspace" exact>
          <LayoutDashboard className="size-4" aria-hidden /> Dashboard
        </NavLink>
        <NavLink href="/workspace/programmes">
          <BookOpen className="size-4" aria-hidden /> Curriculum
        </NavLink>
        <NavLink href="/workspace/documents">
          <FileText className="size-4" aria-hidden /> Documents
        </NavLink>
        <NavLink href="/workspace/settings">
          <Settings className="size-4" aria-hidden /> Settings
        </NavLink>
      </nav>

      <div className="grid gap-1">
        <p className="px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Agents</p>
        <nav className="grid gap-0.5" aria-label="Agents">
          {listAgents().map((agent) => (
            <NavLink key={agent.id} href={`/workspace/agents/${agent.id}`}>
              <AgentAvatar agent={agent} size="sm" />
              <span className="truncate">
                <span className="font-medium">{agent.codename}</span>
                <span className="block truncate text-xs text-muted-foreground">{agent.title}</span>
              </span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="mt-auto grid gap-2 border-t pt-4 text-sm">
        <p className="truncate font-medium">{user.fullName ?? user.email}</p>
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="sm" className="w-full justify-start">
            <LogOut aria-hidden /> Sign out
          </Button>
        </form>
      </div>
    </aside>
  );
}
