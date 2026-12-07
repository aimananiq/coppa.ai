import Link from "next/link";
import { BookOpen, FileStack, FileText, FolderDown, LayoutDashboard, LogOut, Plus, Settings, Upload } from "lucide-react";
import { Logo } from "@/components/app/logo";
import { InstitutionSwitcher } from "@/components/app/institution-switcher";
import { NavLink } from "@/components/app/nav-link";
import { ThemeToggle } from "@/components/app/theme";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/actions/auth";
import { listAgents } from "@/lib/agents/registry";
import type { ActiveMembership, SessionUser } from "@/lib/auth/dal";
import { ROLE_LABELS } from "@/lib/rbac/roles";
import { LocaleSwitch } from "@/components/app/locale-switch";
import { themeLabels } from "@/lib/i18n/theme-labels";
import { translator, type Locale } from "@/lib/i18n/dictionaries";

export function Sidebar({
  user,
  active,
  memberships,
  locale,
}: {
  user: SessionUser;
  active: ActiveMembership;
  memberships: ActiveMembership[];
  locale: Locale;
}) {
  const t = translator(locale);
  return (
    <aside className="flex w-full flex-col gap-6 border-b bg-sidebar p-4 text-sidebar-foreground md:sticky md:top-0 md:h-dvh md:w-72 md:overflow-y-auto md:border-r md:border-b-0">
      <Logo href="/workspace" />
      <div className="grid gap-2">
        <InstitutionSwitcher memberships={memberships} activeId={active.institutionId} />
        <div className="flex items-center justify-between text-xs">
          <Badge variant="secondary">{ROLE_LABELS[active.role]}</Badge>
          <Link href="/workspace/onboarding" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
            <Plus className="size-3" aria-hidden /> {t("nav.newInstitution")}
          </Link>
        </div>
      </div>

      <nav className="grid gap-1" aria-label="Workspace">
        <NavLink href="/workspace" exact>
          <LayoutDashboard className="size-4" aria-hidden /> {t("nav.dashboard")}
        </NavLink>
        <NavLink href="/workspace/upload">
          <Upload className="size-4" aria-hidden /> {t("nav.upload")}
        </NavLink>
        <NavLink href="/workspace/programmes">
          <BookOpen className="size-4" aria-hidden /> {t("nav.curriculum")}
        </NavLink>
        <NavLink href="/workspace/documents">
          <FileText className="size-4" aria-hidden /> {t("nav.documents")}
        </NavLink>
        <NavLink href="/workspace/coursefiles">
          <FileStack className="size-4" aria-hidden /> {t("nav.coursefiles")}
        </NavLink>
        <NavLink href="/workspace/files">
          <FolderDown className="size-4" aria-hidden /> {t("nav.files")}
        </NavLink>
        <NavLink href="/workspace/settings">
          <Settings className="size-4" aria-hidden /> {t("nav.settings")}
        </NavLink>
      </nav>

      <div className="grid gap-1">
        <p className="px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("nav.agents")}</p>
        <nav className="grid gap-0.5" aria-label={t("nav.agents")}>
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
        <Link href="/account/security" className="truncate font-medium hover:underline">{user.fullName ?? user.email}</Link>
        <div className="flex flex-wrap gap-1">
          <ThemeToggle labels={themeLabels(t)} />
          <LocaleSwitch locale={locale} />
        </div>
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="sm" className="w-full justify-start">
            <LogOut aria-hidden /> {t("nav.signOut")}
          </Button>
        </form>
      </div>
    </aside>
  );
}
