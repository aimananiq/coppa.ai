import { CreditCard, HardDrive, Smartphone } from "lucide-react";
import { NavLink } from "@/components/app/nav-link";
import { getT } from "@/lib/i18n/server";

export default async function SettingsLayout({ children }: LayoutProps<"/workspace/settings">) {
  const t = await getT();
  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-8">
      <header className="grid gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t("settings.title")}</h1>
        <nav aria-label={t("nav.settings")} className="flex flex-wrap gap-1">
          <NavLink href="/workspace/settings" exact>{t("settings.members")}</NavLink>
          <NavLink href="/workspace/settings/ai">{t("settings.ai")}</NavLink>
          <NavLink href="/workspace/settings/rulesets">{t("settings.rulesets")}</NavLink>
          <NavLink href="/workspace/settings/templates">{t("settings.templates")}</NavLink>
          <NavLink href="/workspace/settings/knowledge">{t("settings.knowledge")}</NavLink>
          <NavLink href="/workspace/settings/audit">{t("settings.audit")}</NavLink>
          <NavLink href="/account/security">{t("settings.security")}</NavLink>
          <NavLink href="/workspace/settings/whatsapp">
            <Smartphone className="size-3.5" aria-hidden />
            {t("settings.nav.whatsapp")}
          </NavLink>
          <NavLink href="/workspace/settings/drive">
            <HardDrive className="size-3.5" aria-hidden />
            {t("settings.nav.drive")}
          </NavLink>
          <NavLink href="/workspace/settings/subscription">
            <CreditCard className="size-3.5" aria-hidden />
            {t("settings.nav.subscription")}
          </NavLink>
        </nav>
      </header>
      {children}
    </div>
  );
}
