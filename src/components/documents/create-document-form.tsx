"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createDocument } from "@/lib/actions/documents";
import type { FormState } from "@/lib/actions/auth";
import { DOCUMENT_TYPES } from "@/lib/documents/types";

export function CreateDocumentForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createDocument, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-[1fr_16rem_auto] sm:items-end">
      <div className="grid gap-2">
        <Label htmlFor="title">Title</Label>
        <Input id="title" name="title" required maxLength={300} placeholder="e.g. BIT2023 Data Structures — Table 4" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="docType">Document type</Label>
        <select id="docType" name="docType" required className="h-8 rounded-lg border bg-background px-2 text-sm">
          {DOCUMENT_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Creating…" : "Create document"}
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-3">
          {state.error}
        </p>
      )}
    </form>
  );
}
