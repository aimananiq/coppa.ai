"use client";

import { useRef, useState, type DragEvent, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { Icon, IconButton, Button } from "@/components/m3";
import { GenerationStatus } from "@/components/app/generation-status";

interface FileUploadProps {
  canGenerate: boolean;
}

type UploadState =
  | { status: "idle" }
  | { status: "selected"; file: File }
  | { status: "uploading"; file: File }
  | { status: "streaming"; file: File }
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
  const [sseResponse, setSseResponse] = useState<Response | null>(null);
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

      if (!res.ok) {
        // Non-OK responses are still JSON error payloads
        const json = (await res.json()) as {
          error?: { code: string; message: string };
        };
        setState({
          status: "error",
          message: json.error?.message ?? `Server error (${res.status}).`,
        });
        return;
      }

      // OK response is an SSE stream — hand it to GenerationStatus
      setSseResponse(res);
      setState({ status: "streaming", file });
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
  const isStreaming = state.status === "streaming";
  const hasFile = state.status === "selected" || state.status === "uploading" || state.status === "streaming";
  const selectedFile =
    state.status === "selected" || state.status === "uploading" || state.status === "streaming"
      ? state.file
      : null;

  return (
    <div className="grid gap-4">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED}
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
        onChange={onInputChange}
        disabled={!canGenerate || isUploading || isStreaming}
      />

      {hasFile && selectedFile ? (
        <>
          {/* File selected state */}
          <div className="rounded-[28px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] p-6 flex items-center gap-4">
            <Icon name="description" size={40} className="text-[var(--md-sys-color-primary)] shrink-0" aria-hidden />
            <div className="flex-1 min-w-0">
              <p className="text-[16px] leading-[24px] font-medium truncate">{selectedFile.name}</p>
              <p className="text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)]">{formatBytes(selectedFile.size)}</p>
            </div>
            {!isUploading && !isStreaming && (
              <IconButton
                icon="close"
                label="Remove file"
                onClick={(e) => {
                  e.stopPropagation();
                  onReset();
                }}
              />
            )}
          </div>

          {/* Generate button or SSE progress */}
          {isStreaming && sseResponse ? (
            <GenerationStatus
              sseResponse={sseResponse}
              onComplete={(result) => {
                setState({ status: "done", eventId: result.generationId });
                setTimeout(() => {
                  router.push(`/workspace/coursefiles/${result.generationId}`);
                }, 1500);
              }}
            />
          ) : (state.status === "selected" || state.status === "uploading") ? (
            <div className="flex justify-end">
              <Button
                variant="filled"
                icon={isUploading ? "progress_activity" : "arrow_forward"}
                onClick={onGenerate}
                disabled={state.status !== "selected" || !canGenerate}
                aria-label={
                  isUploading
                    ? "Uploading file, please wait"
                    : "Generate coursefiles from uploaded file"
                }
              >
                {isUploading ? "Uploading…" : "Generate 7 coursefiles"}
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        /* Drop zone — empty state */
        <div
          role="button"
          tabIndex={canGenerate && !isUploading ? 0 : -1}
          aria-label="Upload file: click or drag and drop"
          aria-disabled={!canGenerate || isUploading}
          data-dragover={isDragOver || undefined}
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
            "rounded-[28px] border-2 border-dashed flex flex-col items-center gap-4 p-10 text-center transition-colors",
            canGenerate && !isUploading
              ? "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-sys-color-primary)] focus-visible:ring-offset-2"
              : "cursor-not-allowed opacity-50",
            isDragOver && canGenerate
              ? "border-[var(--md-sys-color-primary)] bg-[color-mix(in_srgb,var(--md-sys-color-primary-container)_20%,transparent)]"
              : "border-[var(--md-sys-color-outline)] bg-[var(--md-sys-color-surface-container-lowest)]",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <Icon
            name="upload_file"
            size={48}
            className="text-[var(--md-sys-color-on-surface-variant)]"
            aria-hidden
          />
          <div className="grid gap-1">
            <p className="text-[22px] leading-[28px] text-[var(--md-sys-color-on-surface)]">
              {isDragOver ? "Drop to upload" : "Drop your Table 4 here"}
            </p>
            <p className="text-[14px] leading-[20px] text-[var(--md-sys-color-on-surface-variant)]">
              PDF, Word (.docx) or Excel (.xlsx/.xlsm) · max 10 MB
            </p>
          </div>
          <Button
            variant="tonal"
            icon="folder_open"
            onClick={(e) => {
              e.stopPropagation();
              if (canGenerate && !isUploading) inputRef.current?.click();
            }}
            disabled={!canGenerate || isUploading}
            type="button"
          >
            Browse files
          </Button>
        </div>
      )}

      {/* Error message */}
      {state.status === "error" && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[12px] bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] p-4"
        >
          <Icon name="error" size={20} aria-hidden />
          <span className="text-[14px] leading-[20px]">{state.message}</span>
        </div>
      )}

      {/* Success (brief — router.push will redirect) */}
      {state.status === "done" && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-[12px] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] p-4"
        >
          <Icon name="check_circle" size={20} aria-hidden />
          <span className="text-[14px] leading-[20px]">Generation complete. Redirecting to your coursefiles…</span>
        </div>
      )}
    </div>
  );
}
