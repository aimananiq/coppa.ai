import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const callbackError = params.error === "auth_callback";
  return (
    <AuthShell title="Sign in" description="Welcome back to your academic workspace.">
      {callbackError && (
        <p role="alert" className="text-sm text-destructive">
          That sign-in link is invalid or has expired. Please sign in again.
        </p>
      )}
      <AuthForm mode="login" next={next} />
    </AuthShell>
  );
}
