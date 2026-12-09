"use client";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}

export function Switch({ checked, onChange, label, disabled }: SwitchProps) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-8 w-[52px] shrink-0 cursor-pointer items-center rounded-full border-2 transition-colors duration-150",
        "focus-visible:outline-3 focus-visible:outline-[var(--md-sys-color-primary)] focus-visible:outline-offset-2",
        checked ? "border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)]"
          : "border-[var(--md-sys-color-outline)] bg-[var(--md-sys-color-surface-container-highest)]",
        disabled && "opacity-38 pointer-events-none",
      )}
    >
      <span className={cn(
        "flex items-center justify-center rounded-full transition-all duration-150",
        checked ? "h-6 w-6 translate-x-5 bg-[var(--md-sys-color-on-primary)]"
          : "h-4 w-4 translate-x-1 bg-[var(--md-sys-color-outline)]",
      )}>
        {checked && <Icon name="check" size={18} className="text-[var(--md-sys-color-primary)]" />}
      </span>
    </button>
  );
}
