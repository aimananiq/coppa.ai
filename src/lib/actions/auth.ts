"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/http/safe-redirect";
import { checkSignInLimits, clientAddress, rateLimit } from "@/lib/rate-limit";

export interface FormState {
  error?: string;
  message?: string;
}

const credentials = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

function safeNext(value: FormDataEntryValue | null): string {
  return safeRedirectPath(value);
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  // Per email always (caps distributed guessing); additionally per trusted address+email when known.
  const limited = await checkSignInLimits(parsed.data.email, await clientAddress());
  if (!limited.ok) return { error: `Too many sign-in attempts. Try again in ${Math.ceil(limited.retryAfterSec / 60)} minute(s).` };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Invalid email or password." };
  // A user with a verified second factor must complete the challenge before anything else
  // (the redirect target renders inside this request, so the proxy check alone is not enough).
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const next = safeNext(formData.get("next"));
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect(`/mfa?next=${encodeURIComponent(next)}`);
  redirect(next);
}

const signUpSchema = credentials.extend({
  fullName: z.string().trim().min(2, "Enter your full name").max(120),
  phone: z.string().trim().max(20).optional().default(""),
});

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signUpSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    fullName: formData.get("fullName"),
    phone: formData.get("phone") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const limited = await rateLimit("signUp", (await clientAddress()) ?? "unattributed");
  if (!limited.ok) return { error: `Too many sign-ups from this network. Try again in ${Math.ceil(limited.retryAfterSec / 60)} minute(s).` };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName, phone: parsed.data.phone || undefined },
      emailRedirectTo: `${publicEnv().NEXT_PUBLIC_APP_URL}/auth/callback${
        typeof formData.get("next") === "string" && formData.get("next")
          ? `?next=${encodeURIComponent(safeNext(formData.get("next")))}`
          : ""
      }`,
    },
  });
  if (error) return { error: error.message };
  const nextRaw = formData.get("next");
  const next = typeof nextRaw === "string" && nextRaw ? safeNext(nextRaw) : null;
  if (data.session) redirect(next ?? "/workspace/onboarding");
  return { message: "Check your email to confirm your account, then sign in." };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
