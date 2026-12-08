"use client";

import { useActionState, startTransition } from "react";
import { Button } from "@/components/ui/button";
import { disconnectDrive } from "@/lib/actions/drive";
import type { ActionResult } from "@/lib/actions/context";

export function DriveDisconnect() {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    disconnectDrive,
    null,
  );

  return (
    <form
      aria-label="Disconnect Google Drive"
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (
          !window.confirm(
            "Disconnect Google Drive? Generated documents will no longer be delivered to your Drive. You can reconnect at any time.",
          )
        ) {
          return;
        }
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="destructive" size="sm" disabled={pending}>
          {pending ? "Disconnecting…" : "Disconnect Google Drive"}
        </Button>

        {state && !state.ok && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        {state?.ok && state.message && (
          <p role="status" className="text-sm text-green-600 dark:text-green-400">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
