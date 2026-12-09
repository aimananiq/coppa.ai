import { cn } from "@/lib/utils";
import { Icon } from "./icon";

interface SearchBarProps extends React.InputHTMLAttributes<HTMLInputElement> {
  compact?: boolean;
}

export function SearchBar({ compact, className, ...props }: SearchBarProps) {
  return (
    <div className={cn("flex items-center gap-3 rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] px-4", compact ? "h-12" : "h-14", className)}>
      <Icon name="search" size={24} className="text-[var(--md-sys-color-on-surface-variant)] shrink-0" />
      <input type="text" className="min-w-0 flex-1 border-none bg-transparent text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface)] outline-none placeholder:text-[var(--md-sys-color-on-surface-variant)]" {...props} />
    </div>
  );
}
