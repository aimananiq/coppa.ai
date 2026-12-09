"use client";

import { useState } from "react";
import { FilterChip, SearchBar, ListRow, Button, EmptyState, StatusChip } from "@/components/m3";
import { documentTypeLabel } from "@/lib/documents/types";
import { DocumentsNewSheet } from "./documents-new-sheet";

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

function docStatusVariant(status: string): "completed" | "processing" | "needs-review" | "failed" | "not-configured" {
  switch (status) {
    case "approved": return "completed";
    case "in_review": return "needs-review";
    case "draft": return "processing";
    default: return "not-configured";
  }
}

interface DocumentItem {
  id: string;
  title: string;
  doc_type: string;
  status: string;
  current_version: number;
  updated_at: string;
  course: { code: string } | null;
}

interface DocumentsListProps {
  documents: DocumentItem[];
  templates: Array<{ id: string; docType: string; label: string }>;
  courses: Array<{ id: string; label: string }>;
  canCreate: boolean;
}

export function DocumentsList({ documents, templates, courses, canCreate }: DocumentsListProps) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Derive unique doc types
  const docTypes = Array.from(new Set(documents.map((d) => d.doc_type)));

  const filtered = documents
    .filter((d) => filter === "all" || d.doc_type === filter)
    .filter((d) => !search || d.title.toLowerCase().includes(search.toLowerCase()));

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function clearSelection() {
    setSelectedIds([]);
  }

  return (
    <div className="grid gap-4">
      {/* Top bar: search + new button */}
      <div className="flex items-center gap-3">
        <SearchBar
          placeholder="Search documents…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1"
        />
        {canCreate && (
          <Button variant="filled" icon="add" onClick={() => setSheetOpen(true)}>
            New document
          </Button>
        )}
      </div>

      {/* Filter chips */}
      <div className="flex flex-wrap items-center gap-2">
        <FilterChip label="All" selected={filter === "all"} onClick={() => setFilter("all")} />
        {docTypes.map((type) => (
          <FilterChip
            key={type}
            label={documentTypeLabel(type)}
            selected={filter === type}
            onClick={() => setFilter(type)}
          />
        ))}
      </div>

      {/* Document list */}
      {filtered.length === 0 ? (
        <EmptyState
          icon="description"
          title="No documents yet"
          description={search ? "No documents match your search." : "Create a document to get started."}
        />
      ) : (
        <div className="rounded-[16px] overflow-hidden border border-[var(--md-sys-color-outline-variant)]">
          {filtered.map((d) => (
            <ListRow
              key={d.id}
              href={`/workspace/documents/${d.id}`}
              icon="description"
              primary={d.title}
              secondary={`${documentTypeLabel(d.doc_type)}${d.course?.code ? ` · ${d.course.code}` : ""} · v${d.current_version} · ${dateFmt.format(new Date(d.updated_at))}`}
              trailing={<StatusChip variant={docStatusVariant(d.status)} />}
              selected={selectedIds.includes(d.id)}
              onClick={undefined}
            />
          ))}
        </div>
      )}

      {/* Contextual action bar */}
      {selectedIds.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 rounded-full bg-[var(--md-sys-color-surface-container-high)] shadow-[0_4px_8px_3px_rgba(0,0,0,.15)] px-6 py-3 flex items-center gap-4">
          <span className="text-[14px] leading-[20px] font-medium text-[var(--md-sys-color-on-surface)]">
            {selectedIds.length} selected
          </span>
          <Button variant="text" icon="close" onClick={clearSelection}>
            Clear
          </Button>
        </div>
      )}

      {/* New document sheet */}
      {canCreate && (
        <DocumentsNewSheet
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          templates={templates}
          courses={courses}
        />
      )}
    </div>
  );
}
