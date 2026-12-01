"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/http/safe-redirect";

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
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Invalid email or password." };
  redirect(safeNext(formData.get("next")));
}

const signUpSchema = credentials.extend({ fullName: z.string().trim().min(2, "Enter your full name").max(120) });

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signUpSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    fullName: formData.get("fullName"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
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
