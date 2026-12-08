"use client";

import { useActionState, startTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pairWhatsApp, type PairResult } from "@/lib/actions/whatsapp";

export function WhatsAppPair() {
  const [state, formAction, pending] = useActionState<PairResult | null, FormData>(
    pairWhatsApp,
    null,
  );

  const pairingCode = state?.ok ? state.pairingCode : null;

  return (
    <div className="grid gap-4">
      {!pairingCode && (
        <form
          aria-label="Pair WhatsApp"
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            startTransition(() => formAction(data));
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="wa-phone">Phone number</Label>
            <Input
              id="wa-phone"
              name="phone"
              type="tel"
              placeholder="+60123456789"
              autoComplete="tel"
              required
              aria-describedby="wa-phone-hint"
              className="max-w-xs"
            />
            <p id="wa-phone-hint" className="text-xs text-muted-foreground">
              Include your country code, e.g. +60 for Malaysia.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? "Requesting code…" : "Get pairing code"}
            </Button>

            {state && !state.ok && (
              <p role="alert" className="text-sm text-destructive">
                {state.error}
              </p>
            )}
          </div>
        </form>
      )}

      {pairingCode && (
        <div
          role="status"
          aria-live="polite"
          className="grid gap-3 rounded-lg border border-border bg-muted/40 p-4"
        >
          <p className="text-sm font-medium">Your pairing code is ready</p>
          <p className="font-mono text-2xl tracking-widest">{pairingCode}</p>
          <ol className="grid list-decimal gap-1 pl-4 text-sm text-muted-foreground">
            <li>Open WhatsApp on your phone.</li>
            <li>
              Go to <strong>Linked Devices</strong> &rarr; <strong>Link with phone number</strong>.
            </li>
            <li>Enter the code above when prompted.</li>
          </ol>
          <p className="text-xs text-muted-foreground">
            The page will update automatically once pairing is confirmed.
          </p>
        </div>
      )}
    </div>
  );
}
