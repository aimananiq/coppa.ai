import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { getT } from "@/lib/i18n/server";
import { authLabels } from "@/lib/i18n/auth-labels";

export const metadata: Metadata = { title: "Create account" };
// Render per request so the Supabase setup notice reflects runtime (not build-time) env.
export const dynamic = "force-dynamic";

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const t = await getT();
  return (
    <AuthShell title={t("auth.signUp.title")} description={t("auth.signUp.desc")}>
      <AuthForm mode="signup" next={next} labels={authLabels(t)} />
    </AuthShell>
  );
}
