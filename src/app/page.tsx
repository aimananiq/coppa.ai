import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckSquare,
  ClipboardCheck,
  FileCheck2,
  GitBranch,
  ShieldCheck,
  TrendingUp,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/app/logo";
import { ThemeToggle } from "@/components/app/theme";
import { buttonVariants } from "@/components/ui/button";
import { LocaleSwitch } from "@/components/app/locale-switch";
import { themeLabels } from "@/lib/i18n/theme-labels";
import { getLocale } from "@/lib/i18n/server";
import { translator, type MessageKey } from "@/lib/i18n/dictionaries";

const DOC_ICONS: LucideIcon[] = [
  ClipboardCheck,
  Calendar,
  GitBranch,
  CheckSquare,
  Users,
  BookOpen,
  TrendingUp,
];

export default async function Home() {
  const locale = await getLocale();
  const t = translator(locale);
  const PILLARS = [
    { icon: Workflow, title: t("landing.p1.title"), body: t("landing.p1.body") },
    { icon: ShieldCheck, title: t("landing.p2.title"), body: t("landing.p2.body") },
    { icon: FileCheck2, title: t("landing.p3.title"), body: t("landing.p3.body") },
  ];
  const DOCS = ([1, 2, 3, 4, 5, 6, 7] as const).map((n) => ({
    icon: DOC_ICONS[n - 1]!,
    title: t(`landing.docs.${n}.title` as MessageKey),
    body: t(`landing.docs.${n}.body` as MessageKey),
  }));
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2">
          <LocaleSwitch locale={locale} />
          <ThemeToggle labels={themeLabels(t)} />
          <Link href="/login" className={buttonVariants({ variant: "ghost" })}>
            {t("nav.signIn")}
          </Link>
          <Link href="/signup" className={buttonVariants()}>
            {t("nav.getStarted")}
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 pt-16 pb-20 text-center sm:px-6">
          <p className="mx-auto mb-5 w-fit rounded-full border bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">
            {t("landing.eyebrow")}
          </p>
          <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
            {t("landing.title")}
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-pretty text-muted-foreground">
            {t("landing.lead")}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/signup" className={buttonVariants({ size: "lg" })}>
              {t("landing.cta")} <ArrowRight data-icon="inline-end" aria-hidden />
            </Link>
            <Link href="/login" className={buttonVariants({ size: "lg", variant: "outline" })}>
              {t("nav.signIn")}
            </Link>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-20 sm:grid-cols-3 sm:px-6">
          {PILLARS.map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-2xl border bg-card p-6">
              <Icon className="mb-4 size-6 text-primary" aria-hidden />
              <h2 className="font-semibold">{title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
        </section>

        <section className="border-t bg-muted/40">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight">{t("landing.docs.title")}</h2>
            <p className="mt-2 text-muted-foreground">{t("landing.docs.lead")}</p>
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {DOCS.map(({ icon: Icon, title, body }) => (
                <li key={title} className="rounded-2xl border bg-card p-5">
                  <Icon className="mb-3 size-5 text-primary" aria-hidden />
                  <p className="font-semibold">{title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t py-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} coursefile.ai · {t("landing.footer")}
        {" · "}
        <Link href="/privacy" className="underline-offset-4 hover:underline">
          Privacy Policy
        </Link>
        {" · "}
        <Link href="/terms" className="underline-offset-4 hover:underline">
          Terms of Service
        </Link>
      </footer>
    </div>
  );
}
