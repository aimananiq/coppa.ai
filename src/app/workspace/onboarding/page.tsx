import type { Metadata } from "next";
import { OnboardingForm } from "@/components/app/onboarding-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Set up your institution" };

export default async function OnboardingPage() {
  await requireUser();
  return (
    <div className="flex flex-1 items-center justify-center bg-muted/40 px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl">Set up your institution</h1>
          </CardTitle>
          <CardDescription>
            Your institution is your private, isolated workspace. You will be its owner and can invite colleagues later.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OnboardingForm />
        </CardContent>
      </Card>
    </div>
  );
}
