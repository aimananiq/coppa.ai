import Link from "next/link";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/m3/button";
import { Logo } from "@/components/app/logo";
import { ThemeToggle } from "@/components/app/theme";
import { LocaleSwitch } from "@/components/app/locale-switch";
import { themeLabels } from "@/lib/i18n/theme-labels";
import { getLocale } from "@/lib/i18n/server";
import { translator, type MessageKey } from "@/lib/i18n/dictionaries";

const DOC_ICONS: string[] = [
  "assignment_turned_in",
  "calendar_today",
  "account_tree",
  "check_box",
  "group",
  "menu_book",
  "trending_up",
];

export default async function Home() {
  const locale = await getLocale();
  const t = translator(locale);
  const PILLARS = [
    { icon: "account_tree", title: t("landing.p1.title"), body: t("landing.p1.body") },
    { icon: "shield_check", title: t("landing.p2.title"), body: t("landing.p2.body") },
    { icon: "fact_check", title: t("landing.p3.title"), body: t("landing.p3.body") },
  ];
  const DOCS = ([1, 2, 3, 4, 5, 6, 7] as const).map((n) => ({
    icon: DOC_ICONS[n - 1]!,
    title: t(`landing.docs.${n}.title` as MessageKey),
    body: t(`landing.docs.${n}.body` as MessageKey),
  }));
  return (
    <div className="flex flex-1 flex-col bg-[var(--md-sys-color-background)] text-[var(--md-sys-color-on-background)]">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2">
          <LocaleSwitch locale={locale} />
          <ThemeToggle labels={themeLabels(t)} />
          <Link
            href="/login"
            className="inline-flex h-10 items-center rounded-[20px] px-6 text-sm font-medium text-[var(--md-sys-color-primary)] transition-colors hover:bg-[var(--md-sys-color-primary-container)]/30"
          >
            {t("nav.signIn")}
          </Link>
          <Button variant="filled" href="/signup">
            {t("nav.getStarted")}
          </Button>
        </nav>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pt-16 pb-20 text-center sm:px-6">
          <p className="mx-auto mb-5 w-fit rounded-full bg-[var(--md-sys-color-secondary-container)] px-3 py-1 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)]">
            {t("landing.eyebrow")}
          </p>
          <h1 className="type-headline-large mx-auto max-w-3xl text-balance sm:text-[3.5rem] sm:leading-[4rem]">
            {t("landing.title")}
          </h1>
          <p className="mx-auto mt-6 max-w-2xl type-body-large text-pretty text-[var(--md-sys-color-on-surface-variant)]">
            {t("landing.lead")}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button variant="filled" href="/signup" icon="arrow_forward">
              {t("landing.cta")}
            </Button>
            <Button variant="outlined" href="/login">
              {t("nav.signIn")}
            </Button>
          </div>
        </section>

        {/* Pillars / Features */}
        <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-20 sm:grid-cols-3 sm:px-6">
          {PILLARS.map(({ icon, title, body }) => (
            <div
              key={title}
              className="rounded-[28px] bg-[var(--md-sys-color-surface-container)] p-6"
            >
              <div className="mb-4 flex size-10 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)]">
                <Icon name={icon} size={20} className="text-[var(--md-sys-color-on-primary-container)]" aria-hidden />
              </div>
              <h2 className="type-title-medium font-semibold">{title}</h2>
              <p className="mt-2 type-body-medium text-[var(--md-sys-color-on-surface-variant)]">{body}</p>
            </div>
          ))}
        </section>

        {/* Document cards */}
        <section className="bg-[var(--md-sys-color-surface-container-low)]">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <h2 className="type-headline-small font-semibold">{t("landing.docs.title")}</h2>
            <p className="mt-2 type-body-large text-[var(--md-sys-color-on-surface-variant)]">{t("landing.docs.lead")}</p>
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {DOCS.map(({ icon, title, body }) => (
                <li
                  key={title}
                  className="rounded-[28px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-5"
                >
                  <div className="mb-3 flex size-9 items-center justify-center rounded-full bg-[var(--md-sys-color-secondary-container)]">
                    <Icon name={icon} size={18} className="text-[var(--md-sys-color-on-secondary-container)]" aria-hidden />
                  </div>
                  <p className="type-title-small font-semibold">{title}</p>
                  <p className="mt-1 type-body-medium text-[var(--md-sys-color-on-surface-variant)]">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* CTA footer section */}
        <section className="mx-auto max-w-6xl px-4 py-20 text-center sm:px-6">
          <h2 className="type-headline-medium font-semibold">{t("landing.title")}</h2>
          <p className="mx-auto mt-4 max-w-xl type-body-large text-[var(--md-sys-color-on-surface-variant)]">
            {t("landing.lead")}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button variant="filled" href="/signup" icon="arrow_forward">
              {t("landing.cta")}
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--md-sys-color-outline-variant)] py-8 text-center type-body-small text-[var(--md-sys-color-on-surface-variant)]">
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
