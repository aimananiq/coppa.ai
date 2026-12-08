"use client";

import { useRef, useState, type DragEvent, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, AlertCircle, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

interface FileUploadProps {
  canGenerate: boolean;
}

type UploadState =
  | { status: "idle" }
  | { status: "selected"; file: File }
  | { status: "uploading"; file: File }
  | { status: "done"; eventId: string }
  | { status: "error"; message: string };

const ACCEPTED = ".pdf,.docx,.xlsx,.xlsm";
const ACCEPTED_MIME = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel.sheet.macroenabled.12",
  "application/vnd.ms-excel",
]);
const MAX_SIZE = 10 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function validateFile(file: File): string | null {
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_SIZE) return `File is too large (${formatBytes(file.size)}). Maximum is 10 MB.`;
  if (!ACCEPTED_MIME.has(file.type) && file.type !== "") {
    return "Unsupported file type. Upload a PDF, Word (.docx), or Excel (.xlsx/.xlsm) file.";
  }
  return null;
}

export function FileUpload({ canGenerate }: FileUploadProps) {
  const [state, setState] = useState<UploadState>({ status: "idle" });
  const [isDragOver, setIsDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const file = files[0]!;
    const error = validateFile(file);
    if (error) {
      setState({ status: "error", message: error });
      return;
    }
    setState({ status: "selected", file });
  }

  function onDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragOver(true);
  }

  function onDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragOver(false);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragOver(false);
    handleFiles(e.dataTransfer.files);
  }

  function onInputChange(e: ChangeEvent<HTMLInputElement>) {
    handleFiles(e.target.files);
    // Reset input so the same file can be re-selected after an error
    e.target.value = "";
  }

  async function onGenerate() {
    if (state.status !== "selected") return;
    const file = state.file;
    setState({ status: "uploading", file });

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/generate", { method: "POST", body: formData });
      const json = (await res.json()) as {
        eventId?: string;
        error?: { code: string; message: string };
      };

      if (!res.ok || json.error) {
        setState({
          status: "error",
          message: json.error?.message ?? `Server error (${res.status}).`,
        });
        return;
      }

      const eventId = json.eventId;
      if (!eventId) {
        setState({ status: "error", message: "No event ID returned from server." });
        return;
      }

      setState({ status: "done", eventId });
      router.push(`/workspace/coursefiles/${eventId}`);
    } catch (err) {
      setState({
        status: "error",
        message: err instanceof Error ? err.message : "Network error. Please try again.",
      });
    }
  }

  function onReset() {
    setState({ status: "idle" });
    if (inputRef.current) inputRef.current.value = "";
  }

  const isUploading = state.status === "uploading";
  const hasFile = state.status === "selected" || state.status === "uploading";
  const selectedFile =
    state.status === "selected" || state.status === "uploading" ? state.file : null;

  return (
    <div className="grid gap-4">
      {/* Drop zone */}
      <div
        role="button"
        tabIndex={canGenerate && !isUploading ? 0 : -1}
        aria-label="Upload file: click or drag and drop"
        aria-disabled={!canGenerate || isUploading}
        onClick={() => canGenerate && !isUploading && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && canGenerate && !isUploading) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={[
          "rounded-2xl border-2 border-dashed p-8 text-center transition-colors",
          canGenerate && !isUploading
            ? "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            : "cursor-not-allowed opacity-50",
          isDragOver && canGenerate
            ? "border-primary bg-primary/5"
            : "border-border bg-card hover:border-primary/60 hover:bg-muted/50",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
          onChange={onInputChange}
          disabled={!canGenerate || isUploading}
        />

        {hasFile && selectedFile ? (
          <div className="flex flex-col items-center gap-2">
            <FileUp className="size-7 text-primary" aria-hidden />
            <p className="text-sm font-medium break-all">{selectedFile.name}</p>
            <p className="text-xs text-muted-foreground">{formatBytes(selectedFile.size)}</p>
            {!isUploading && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onReset();
                }}
                className="mt-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Remove
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <div className="mx-auto mb-2 flex size-14 items-center justify-center rounded-full bg-muted">
              <FileUp className="size-7 text-muted-foreground" aria-hidden />
            </div>
            <p className="text-sm font-medium">
              {isDragOver ? "Drop to upload" : "Drag and drop your Table 4 here"}
            </p>
            <p className="text-xs text-muted-foreground">
              PDF, Word (.docx) or Excel (.xlsx/.xlsm) · max 10 MB
            </p>
            <p className="mt-1 text-xs text-primary font-medium">or click to browse</p>
          </div>
        )}
      </div>

      {/* Error message */}
      {state.status === "error" && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{state.message}</span>
        </div>
      )}

      {/* Success (brief — router.push will redirect) */}
      {state.status === "done" && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-green-500/30 bg-green-500/5 px-4 py-3 text-sm text-green-700 dark:text-green-400"
        >
          <CheckCircle className="size-4 shrink-0" aria-hidden />
          Generation complete. Redirecting to your coursefiles…
        </div>
      )}

      {/* Generate button */}
      {state.status !== "done" && (
        <Button
          type="button"
          onClick={onGenerate}
          disabled={state.status !== "selected" || !canGenerate}
          className="w-full"
          aria-label={
            isUploading
              ? "Generating coursefiles, please wait"
              : "Generate coursefiles from uploaded file"
          }
        >
          {isUploading ? (
            <>
              <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
              Generating… this takes 3–5 minutes
            </>
          ) : (
            "Generate 7 coursefiles"
          )}
        </Button>
      )}
    </div>
  );
}
