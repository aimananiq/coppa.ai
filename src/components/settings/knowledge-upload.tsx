"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useHydrated } from "@/lib/use-hydrated";

export function KnowledgeUpload() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const hydrated = useHydrated();
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/knowledge", { method: "POST", body: new FormData(e.currentTarget) });
      const body = (await res.json().catch(() => ({}))) as { warning?: string; error?: { message: string } };
      if (!res.ok) {
        setMessage({ kind: "error", text: body.error?.message ?? `Upload failed (${res.status})` });
      } else {
        formRef.current?.reset();
        setMessage(body.warning ? { kind: "error", text: body.warning } : { kind: "ok", text: "Uploaded. Processing has started." });
        router.refresh();
      }
    } catch {
      setMessage({ kind: "error", text: "Connection lost during upload." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} method="post" encType="multipart/form-data" onSubmit={onSubmit} aria-label="Upload knowledge source" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <div className="grid gap-1.5">
        <Label htmlFor="kb-file">File (PDF, DOCX, TXT, MD · max 10 MB)</Label>
        <Input id="kb-file" name="file" type="file" required accept=".pdf,.docx,.txt,.md" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="kb-title">Title (optional)</Label>
        <Input id="kb-title" name="title" maxLength={300} placeholder="Defaults to the file name" />
      </div>
      <Button type="submit" disabled={busy || !hydrated}>
        <Icon name="upload" size={18} aria-hidden /> {busy ? "Uploading…" : "Upload"}
      </Button>
      {message && (
        <p role={message.kind === "error" ? "alert" : "status"} className={`text-sm sm:col-span-3 ${message.kind === "error" ? "text-destructive" : "text-primary"}`}>
          {message.text}
        </p>
      )}
    </form>
  );
}
