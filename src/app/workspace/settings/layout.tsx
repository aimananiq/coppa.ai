import { NavLink } from "@/components/app/nav-link";

export default function SettingsLayout({ children }: LayoutProps<"/workspace/settings">) {
  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-8">
      <header className="grid gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Institution settings</h1>
        <nav aria-label="Settings" className="flex flex-wrap gap-1">
          <NavLink href="/workspace/settings" exact>Members</NavLink>
          <NavLink href="/workspace/settings/rulesets">Rulesets</NavLink>
          <NavLink href="/workspace/settings/templates">Templates</NavLink>
          <NavLink href="/workspace/settings/knowledge">Knowledge</NavLink>
          <NavLink href="/workspace/settings/audit">Audit log</NavLink>
        </nav>
      </header>
      {children}
    </div>
  );
}
