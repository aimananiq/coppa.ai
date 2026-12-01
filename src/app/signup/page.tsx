import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Create account" };
// Render per request so the Supabase setup notice reflects runtime (not build-time) env.
export const dynamic = "force-dynamic";

export default function SignupPage() {
  return (
    <AuthShell title="Create your account" description="Start drafting compliant academic documents with AI.">
      <AuthForm mode="signup" />
    </AuthShell>
  );
}
