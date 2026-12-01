"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, signUp, type FormState } from "@/lib/actions/auth";

export interface AuthLabels {
  fullName: string;
  email: string;
  password: string;
  wait: string;
  signInButton: string;
  createButton: string;
  newHere: string;
  createLink: string;
  haveAccount: string;
  signInLink: string;
}

export function AuthForm({ mode, next, labels: l }: { mode: "login" | "signup"; next?: string; labels: AuthLabels }) {
  const [state, action, pending] = useActionState<FormState, FormData>(mode === "login" ? signIn : signUp, {});
  return (
    <form action={action} className="grid gap-4">
      {mode === "signup" && (
        <div className="grid gap-2">
          <Label htmlFor="fullName">{l.fullName}</Label>
          <Input id="fullName" name="fullName" autoComplete="name" required />
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor="email">{l.email}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="password">{l.password}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          minLength={8}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          required
        />
      </div>
      {next && <input type="hidden" name="next" value={next} />}
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.message && (
        <p role="status" className="text-sm text-primary">
          {state.message}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? l.wait : mode === "login" ? l.signInButton : l.createButton}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        {mode === "login" ? (
          <>
            {l.newHere} <Link className="font-medium text-primary underline-offset-4 hover:underline" href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"}>{l.createLink}</Link>
          </>
        ) : (
          <>
            {l.haveAccount} <Link className="font-medium text-primary underline-offset-4 hover:underline" href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}>{l.signInLink}</Link>
          </>
        )}
      </p>
    </form>
  );
}
