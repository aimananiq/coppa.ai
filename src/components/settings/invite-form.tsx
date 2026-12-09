"use client";
import { useActionState, useEffect, useRef, useState, startTransition } from "react";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createInvitation, type InviteResult } from "@/lib/actions/members";
import { useHydrated } from "@/lib/use-hydrated";
import { ROLE_LABELS, type Role } from "@/lib/rbac/roles";

export function InviteForm({ assignableRoles, mailEnabled }: { assignableRoles: Role[]; mailEnabled: boolean }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<InviteResult | null, FormData>(createInvitation, null);
  const [copied, setCopied] = useState(false);
  const hydrated = useHydrated();

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <div className="grid gap-3">
      <form
        ref={formRef}
        method="post"
        aria-label="Invite member"
        className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          setCopied(false);
          const data = new FormData(e.currentTarget);
          startTransition(() => action(data));
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="invite-email">Email</Label>
          <Input id="invite-email" name="email" type="email" required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="invite-role">Role</Label>
          <select id="invite-role" name="role" defaultValue="lecturer" className="h-8 rounded-lg border bg-background px-2 text-sm">
            {assignableRoles.map((r) => (
              <option key={r} value={r}>{ROLE_LABELS[r]}</option>
            ))}
          </select>
        </div>
        <Button type="submit" disabled={pending || !hydrated}>{pending ? "Creating…" : "Create invitation"}</Button>
        {mailEnabled && (
          <label className="flex items-center gap-2 text-sm sm:col-span-3">
            <input type="checkbox" name="sendEmail" defaultChecked /> Also send the invitation by email
          </label>
        )}
      </form>
      {state && !state.ok && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {state?.ok && state.link && (
        <div role="status" className="grid gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm">
          <p>{state.message} The link below is shown only once and expires in 14 days.</p>
          <div className="flex gap-2">
            <Input readOnly value={state.link} aria-label="Invitation link" onFocus={(e) => e.currentTarget.select()} />
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(state.link!);
                setCopied(true);
              }}
            >
              <Icon name="content_copy" size={18} aria-hidden /> {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
