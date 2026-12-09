import type { Metadata } from "next";
import { OnboardingForm } from "@/components/app/onboarding-form";
import { Card } from "@/components/m3/card";
import { requireUser } from "@/lib/auth/dal";
import { getT } from "@/lib/i18n/server";

export const metadata: Metadata = { title: "Set up your institution" };

export default async function OnboardingPage() {
  await requireUser();
  const t = await getT();
  return (
    <div className="flex flex-1 items-center justify-center bg-[var(--md-sys-color-surface-container-high)]/40 px-4 py-12">
      <Card className="w-full max-w-md">
        <h1 className="mb-1 text-xl font-semibold text-[var(--md-sys-color-on-surface)]">{t("onboarding.title")}</h1>
        <p className="mb-4 text-sm text-[var(--md-sys-color-on-surface-variant)]">{t("onboarding.desc")}</p>
        <OnboardingForm labels={{ name: t("onboarding.name"), slug: t("onboarding.slug"), slugHint: t("onboarding.slugHint"), create: t("onboarding.create"), creating: t("onboarding.creating") }} />
      </Card>
    </div>
  );
}
