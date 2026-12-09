"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { Icon } from "@/components/m3";
import { saveDocumentVersion } from "@/lib/actions/documents";
import { cn } from "@/lib/utils";

const toolbarBtnBase = [
  "inline-flex h-9 w-9 items-center justify-center rounded-[8px] transition-colors duration-150 cursor-pointer",
  "focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)]",
].join(" ");

function ToolbarButton({
  label,
  iconName,
  active,
  onClick,
}: {
  label: string;
  iconName: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={cn(
        toolbarBtnBase,
        active
          ? "bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]"
          : "text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)]",
      )}
    >
      <Icon name={iconName} size={20} aria-hidden />
    </button>
  );
}

function Divider() {
  return <div className="w-px h-6 bg-[var(--md-sys-color-outline-variant)] mx-1 shrink-0" />;
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      inTable: e.isActive("table"),
    }),
  });

  return (
    <div
      className="flex flex-wrap items-center gap-0.5 border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] px-2 py-1.5"
      role="toolbar"
      aria-label="Formatting"
    >
      {/* Text formatting group */}
      <ToolbarButton label="Bold" iconName="format_bold" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()} />
      <ToolbarButton label="Italic" iconName="format_italic" active={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()} />
      <ToolbarButton label="Heading 1" iconName="format_h1" active={state.h1} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} />
      <ToolbarButton label="Heading 2" iconName="format_h2" active={state.h2} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} />
      <Divider />
      {/* Lists */}
      <ToolbarButton label="Bullet list" iconName="format_list_bulleted" active={state.bullet} onClick={() => editor.chain().focus().toggleBulletList().run()} />
      <ToolbarButton label="Numbered list" iconName="format_list_numbered" active={state.ordered} onClick={() => editor.chain().focus().toggleOrderedList().run()} />
      <Divider />
      {/* Insert */}
      <ToolbarButton label="Insert table" iconName="table" active={false} onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} />
      {state.inTable && (
        <>
          <ToolbarButton label="Add row" iconName="add_row_below" active={false} onClick={() => editor.chain().focus().addRowAfter().run()} />
          <ToolbarButton label="Add column" iconName="add_column_right" active={false} onClick={() => editor.chain().focus().addColumnAfter().run()} />
          <ToolbarButton label="Delete row" iconName="remove" active={false} onClick={() => editor.chain().focus().deleteRow().run()} />
        </>
      )}
    </div>
  );
}

export function DocumentEditor({
  documentId,
  version: initialVersion,
  initialContent,
  editable,
  lockedReason,
}: {
  documentId: string;
  version: number;
  initialContent: unknown;
  editable: boolean;
  lockedReason?: string;
}) {
  const [version, setVersion] = useState(initialVersion);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [saving, startSaving] = useTransition();

  const editor = useEditor({
    extensions: [StarterKit, TableKit.configure({ table: { resizable: false } })],
    content: (initialContent as object | null) ?? "",
    editable,
    immediatelyRender: false,
    // Base styles live in globals.css: injected <style> tags break the nonce CSP after client navigation.
    injectCSS: false,
    editorProps: {
      attributes: {
        class: "prose-coppa min-h-[50vh] px-5 py-4 focus:outline-none",
        "aria-label": "Document content",
      },
    },
    onUpdate: () => setDirty(true),
  });

  // A newer version arrived from the server (e.g. an applied AI draft). Adopt it during render
  // (React's pattern for reacting to prop changes) unless the user has unsaved edits.
  const [seenInitial, setSeenInitial] = useState(initialVersion);
  if (seenInitial !== initialVersion) {
    setSeenInitial(initialVersion);
    if (initialVersion > version && !dirty) {
      setVersion(initialVersion);
      setStatus({ kind: "ok", text: `Loaded v${initialVersion}` });
    }
  }
  const loadedVersion = useRef(initialVersion);
  useEffect(() => {
    editor?.setEditable(editable, false);
  }, [editor, editable]);
  useEffect(() => {
    if (!editor || version !== initialVersion || loadedVersion.current >= initialVersion) return;
    editor.commands.setContent((initialContent as object | null) ?? "", { emitUpdate: false });
    loadedVersion.current = initialVersion;
  }, [editor, version, initialVersion, initialContent]);

  function save() {
    if (!editor) return;
    startSaving(async () => {
      const result = await saveDocumentVersion({
        documentId,
        baseVersion: version,
        content: editor.getJSON() as { type: "doc"; content?: unknown[] },
      });
      if (result.ok) {
        loadedVersion.current = result.version;
        setVersion(result.version);
        setDirty(false);
        setStatus({ kind: "ok", text: `Saved as v${result.version}` });
      } else {
        setStatus({ kind: "error", text: result.error });
      }
    });
  }

  return (
    <div className="grid gap-3">
      {/* Action bar */}
      <div className="flex flex-wrap items-center gap-2">
        {editable && (
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving || !editor}
            className={cn(
              "inline-flex items-center gap-2 h-9 px-4 rounded-[20px] text-[14px] font-medium transition-colors",
              "bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]",
              "disabled:opacity-38 disabled:pointer-events-none",
            )}
          >
            <Icon name="save" size={18} aria-hidden />
            {saving ? "Saving…" : "Save version"}
          </button>
        )}
        <a
          className={cn(
            "inline-flex items-center gap-2 h-9 px-4 rounded-[20px] text-[14px] font-medium transition-colors",
            "border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-primary)] bg-transparent",
            dirty && "pointer-events-none opacity-50",
          )}
          aria-disabled={dirty}
          href={`/api/documents/${documentId}/export?format=docx&version=${version}`}
        >
          <Icon name="download" size={18} aria-hidden />
          Word
        </a>
        <a
          className={cn(
            "inline-flex items-center gap-2 h-9 px-4 rounded-[20px] text-[14px] font-medium transition-colors",
            "border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-primary)] bg-transparent",
            dirty && "pointer-events-none opacity-50",
          )}
          aria-disabled={dirty}
          href={`/api/documents/${documentId}/export?format=xlsx&version=${version}`}
        >
          <Icon name="download" size={18} aria-hidden />
          Excel
        </a>
        <span
          data-testid="doc-version"
          className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]"
        >
          v{version}{dirty ? " · unsaved changes" : ""}
        </span>
        {status && (
          <span
            role="status"
            className={cn(
              "text-[13px]",
              status.kind === "error"
                ? "text-[var(--md-sys-color-error)]"
                : "text-[var(--md-sys-color-primary)]",
            )}
          >
            {status.text}
          </span>
        )}
      </div>

      {/* Editor box */}
      <div className="overflow-hidden rounded-[16px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)]">
        {editor && editable && <Toolbar editor={editor} />}
        <EditorContent editor={editor} />
      </div>

      {!editable && (
        <p className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
          {lockedReason ?? "You have read-only access to this document."}
        </p>
      )}
    </div>
  );
}
