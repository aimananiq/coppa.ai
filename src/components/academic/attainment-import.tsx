"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useHydrated } from "@/lib/use-hydrated";

export function AttainmentImport({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const hydrated = useHydrated();
  const [errors, setErrors] = useState<string[]>([]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      const res = await fetch(`/api/courses/${courseId}/attainment`, { method: "POST", body: new FormData(e.currentTarget) });
      const body = (await res.json().catch(() => ({}))) as {
        offeringId?: string;
        error?: { message: string; details?: string[] };
      };
      if (!res.ok || !body.offeringId) {
        setErrors(body.error?.details ?? [body.error?.message ?? `Import failed (${res.status})`]);
      } else {
        router.push(`/workspace/courses/${courseId}/attainment/${body.offeringId}`);
      }
    } catch {
      setErrors(["Connection lost during upload."]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form method="post" encType="multipart/form-data" onSubmit={onSubmit} aria-label="Import attainment" className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
      <div className="grid gap-1.5">
        <Label htmlFor="att-session">Session</Label>
        <Input id="att-session" name="session" required placeholder="e.g. 2026/2027-1" pattern="[A-Za-z0-9 /._\-]{2,40}" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="att-file">Completed template (.xlsx)</Label>
        <Input id="att-file" name="file" type="file" required accept=".xlsx" />
      </div>
      <Button type="submit" disabled={busy || !hydrated}>
        <Icon name="upload" size={18} aria-hidden /> {busy ? "Importing…" : "Import"}
      </Button>
      {errors.length > 0 && (
        <ul role="alert" className="list-disc pl-5 text-sm text-destructive sm:col-span-3">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </form>
  );
}
