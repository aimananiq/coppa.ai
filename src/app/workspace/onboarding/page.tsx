import type { Metadata } from "next";
import { OnboardingForm } from "@/components/app/onboarding-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/dal";
import { getT } from "@/lib/i18n/server";

export const metadata: Metadata = { title: "Set up your institution" };

export default async function OnboardingPage() {
  await requireUser();
  const t = await getT();
  return (
    <div className="flex flex-1 items-center justify-center bg-muted/40 px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl">{t("onboarding.title")}</h1>
          </CardTitle>
          <CardDescription>
            {t("onboarding.desc")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OnboardingForm labels={{ name: t("onboarding.name"), slug: t("onboarding.slug"), slugHint: t("onboarding.slugHint"), create: t("onboarding.create"), creating: t("onboarding.creating") }} />
        </CardContent>
      </Card>
    </div>
  );
}
