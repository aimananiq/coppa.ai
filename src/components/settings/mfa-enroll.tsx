"use client";
import { useActionState, startTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { confirmEnrollment, startEnrollment, type EnrollResult } from "@/lib/actions/mfa";
import type { ActionResult } from "@/lib/actions/context";
import { useHydrated } from "@/lib/use-hydrated";

export function MfaEnroll() {
  const router = useRouter();
  const hydrated = useHydrated();
  const [enroll, startAction, starting] = useActionState<EnrollResult | null, FormData>(startEnrollment, null);
  const [confirm, confirmAction, confirming] = useActionState<ActionResult | null, FormData>(async (prev, fd) => {
    const r = await confirmEnrollment(prev, fd);
    if (r.ok) router.refresh();
    return r;
  }, null);

  if (confirm?.ok) return <p role="status" className="text-sm text-primary">{confirm.message}</p>;

  if (!enroll?.ok || !enroll.factorId) {
    return (
      <form
        method="post"
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => startAction(fd));
        }}
        aria-label="Set up two-factor authentication"
      >
        <div className="grid gap-1.5">
          <Label htmlFor="mfa-password">Confirm your password</Label>
          <Input id="mfa-password" name="password" type="password" autoComplete="current-password" required minLength={8} className="w-64" />
        </div>
        <Button type="submit" disabled={starting || !hydrated}>{starting ? "Preparing…" : "Set up authenticator app"}</Button>
        {enroll && !enroll.ok && <p role="alert" className="w-full text-sm text-destructive">{enroll.error}</p>}
      </form>
    );
  }

  return (
    <div className="grid gap-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>Open an authenticator app (e.g. Google Authenticator, Microsoft Authenticator, 1Password).</li>
        <li>Scan the QR code, or enter the setup key manually.</li>
        <li>Enter the 6-digit code it shows.</li>
      </ol>
      <div className="flex flex-wrap items-start gap-6">
        {/* Supabase returns the QR as an SVG data URI (allowed by img-src data:). */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={enroll.qr} alt="QR code for your authenticator app" width={180} height={180} className="rounded-lg border bg-white p-2" />
        <div className="grid gap-1 text-sm">
          <span className="text-muted-foreground">Setup key</span>
          <code data-testid="mfa-secret" className="rounded bg-muted px-2 py-1 font-mono text-xs break-all">{enroll.secret}</code>
        </div>
      </div>
      <form
        method="post"
        aria-label="Confirm authenticator"
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => confirmAction(fd));
        }}
      >
        <input type="hidden" name="factorId" value={enroll.factorId} />
        <div className="grid gap-1.5">
          <Label htmlFor="mfa-code">6-digit code</Label>
          <Input id="mfa-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required className="w-36" />
        </div>
        <Button type="submit" disabled={confirming || !hydrated}>{confirming ? "Verifying…" : "Turn on"}</Button>
        {confirm && !confirm.ok && <p role="alert" className="w-full text-sm text-destructive">{confirm.error}</p>}
      </form>
    </div>
  );
}
