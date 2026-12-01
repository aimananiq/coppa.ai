"use client";
import { useState, useTransition } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Download, Heading1, Heading2, Italic, List, ListOrdered, Save } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { saveDocumentVersion } from "@/lib/actions/documents";
import { cn } from "@/lib/utils";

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
    }),
  });
  const items = [
    { label: "Bold", icon: Bold, active: state.bold, run: () => editor.chain().focus().toggleBold().run() },
    { label: "Italic", icon: Italic, active: state.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { label: "Heading 1", icon: Heading1, active: state.h1, run: () => editor.chain().focus().toggleHeading({ level: 1 }).run() },
    { label: "Heading 2", icon: Heading2, active: state.h2, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { label: "Bullet list", icon: List, active: state.bullet, run: () => editor.chain().focus().toggleBulletList().run() },
    { label: "Numbered list", icon: ListOrdered, active: state.ordered, run: () => editor.chain().focus().toggleOrderedList().run() },
  ];
  return (
    <div className="flex flex-wrap gap-1 border-b p-2" role="toolbar" aria-label="Formatting">
      {items.map(({ label, icon: Icon, active, run }) => (
        <Button key={label} type="button" variant={active ? "secondary" : "ghost"} size="icon-sm" aria-label={label} aria-pressed={active} onClick={run}>
          <Icon aria-hidden />
        </Button>
      ))}
    </div>
  );
}

export function DocumentEditor({
  documentId,
  version: initialVersion,
  initialContent,
  editable,
}: {
  documentId: string;
  version: number;
  initialContent: unknown;
  editable: boolean;
}) {
  const [version, setVersion] = useState(initialVersion);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [saving, startSaving] = useTransition();

  const editor = useEditor({
    extensions: [StarterKit],
    content: (initialContent as object | null) ?? "",
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "prose-coppa min-h-[50vh] px-5 py-4 focus:outline-none",
        "aria-label": "Document content",
      },
    },
    onUpdate: () => setDirty(true),
  });

  function save() {
    if (!editor) return;
    startSaving(async () => {
      const result = await saveDocumentVersion({
        documentId,
        baseVersion: version,
        content: editor.getJSON() as { type: "doc"; content?: unknown[] },
      });
      if (result.ok) {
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
      <div className="flex flex-wrap items-center gap-2">
        {editable && (
          <Button type="button" onClick={save} disabled={!dirty || saving || !editor}>
            <Save aria-hidden /> {saving ? "Saving…" : "Save version"}
          </Button>
        )}
        <a
          className={cn(buttonVariants({ variant: "outline" }), dirty && "pointer-events-none opacity-50")}
          aria-disabled={dirty}
          href={`/api/documents/${documentId}/export?format=docx&version=${version}`}
        >
          <Download aria-hidden /> Word
        </a>
        <a
          className={cn(buttonVariants({ variant: "outline" }), dirty && "pointer-events-none opacity-50")}
          aria-disabled={dirty}
          href={`/api/documents/${documentId}/export?format=xlsx&version=${version}`}
        >
          <Download aria-hidden /> Excel
        </a>
        <span data-testid="doc-version" className="text-sm text-muted-foreground">v{version}{dirty ? " · unsaved changes" : ""}</span>
        {status && (
          <span role="status" className={cn("text-sm", status.kind === "error" ? "text-destructive" : "text-primary")}>
            {status.text}
          </span>
        )}
      </div>
      <div className="overflow-hidden rounded-2xl border bg-card">
        {editor && editable && <Toolbar editor={editor} />}
        <EditorContent editor={editor} />
      </div>
      {!editable && <p className="text-sm text-muted-foreground">You have read-only access to this document.</p>}
    </div>
  );
}
