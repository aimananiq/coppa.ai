"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/m3";

interface CollapsibleFormProps {
  label: string;
  children: ReactNode;
}

export function CollapsibleForm({ label, children }: CollapsibleFormProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="grid gap-3">
      {!open ? (
        <div>
          <Button variant="tonal" icon="add" onClick={() => setOpen(true)}>
            {label}
          </Button>
        </div>
      ) : (
        <div className="rounded-[12px] border border-[var(--md-sys-color-outline-variant)] p-6 grid gap-4 bg-[var(--md-sys-color-surface-container-lowest)]">
          <div className="flex items-center justify-between">
            <p className="text-[16px] leading-[24px] font-medium text-[var(--md-sys-color-on-surface)]">
              {label}
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] transition-colors text-sm"
              aria-label="Cancel"
            >
              Cancel
            </button>
          </div>
          {children}
        </div>
      )}
    </div>
  );
}
