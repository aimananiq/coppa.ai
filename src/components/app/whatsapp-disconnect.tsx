"use client";

import { useActionState, startTransition } from "react";
import { Button } from "@/components/ui/button";
import { disconnectWhatsApp } from "@/lib/actions/whatsapp";
import type { ActionResult } from "@/lib/actions/context";

export function WhatsAppDisconnect() {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    disconnectWhatsApp,
    null,
  );

  return (
    <form
      aria-label="Disconnect WhatsApp"
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (
          !window.confirm(
            "Disconnect WhatsApp? The session will be stopped and you will need to pair again.",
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
          {pending ? "Disconnecting…" : "Disconnect"}
        </Button>

        {state && !state.ok && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        {state?.ok && state.message && (
          <p role="status" className="text-sm text-primary">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
