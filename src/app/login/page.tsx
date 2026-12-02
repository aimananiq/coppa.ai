import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { getT } from "@/lib/i18n/server";
import { authLabels } from "@/lib/i18n/auth-labels";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const callbackError = params.error === "auth_callback";
  const t = await getT();
  return (
    <AuthShell title={t("auth.signIn.title")} description={t("auth.signIn.desc")}>
      {params.deleted === "1" && (
        <p role="status" className="text-sm text-primary">
          Your account has been deleted.
        </p>
      )}
      {callbackError && (
        <p role="alert" className="text-sm text-destructive">
          {t("auth.callbackError")}
        </p>
      )}
      <AuthForm mode="login" next={next} labels={authLabels(t)} />
    </AuthShell>
  );
}
