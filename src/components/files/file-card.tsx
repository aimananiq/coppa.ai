import { Icon } from "@/components/m3/icon";

export interface FileCardData {
  id: string;
  title: string;
  fileName: string;
  format: "pdf" | "docx" | "xlsx";
  sizeBytes: number;
  pageCount: number | null;
  documentType: string | null;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const FORMAT_ICONS: Record<"pdf" | "docx" | "xlsx", string> = {
  pdf: "picture_as_pdf",
  docx: "edit_document",
  xlsx: "table_chart",
};

/** Attachment card for a file the backend generated, validated and stored (never shown otherwise). */
export function FileCard({ file }: { file: FileCardData }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-background p-3" data-testid="file-card">
      <Icon name={FORMAT_ICONS[file.format]} size={40} className="shrink-0 text-[var(--md-sys-color-primary)]" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={file.fileName}>
          {file.fileName}
        </p>
        <p className="text-xs text-muted-foreground">
          {file.format.toUpperCase()} · {formatBytes(file.sizeBytes)}
          {file.pageCount ? ` · ${file.pageCount} page${file.pageCount === 1 ? "" : "s"}` : ""}
          {file.documentType ? ` · ${file.documentType}` : ""} · saved to your library
        </p>
      </div>
      <div className="flex gap-2">
        {file.format === "pdf" && (
          <a
            href={`/api/files/${file.id}?inline=1`}
            target="_blank"
            rel="noopener"
            className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs hover:bg-muted"
          >
            <Icon name="visibility" size={18} aria-hidden /> Preview
          </a>
        )}
        <a href={`/api/files/${file.id}`} className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2 text-xs text-primary-foreground hover:opacity-90" download>
          <Icon name="download" size={18} aria-hidden /> Download
        </a>
      </div>
    </div>
  );
}
