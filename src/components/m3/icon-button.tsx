import { cn } from "@/lib/utils";
import { Icon } from "./icon";

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: string;
  label: string;
  size?: 40 | 48;
}

export function IconButton({ icon, label, size = 40, className, ...props }: IconButtonProps) {
  return (
    <button
      aria-label={label}
      className={cn(
        "inline-flex items-center justify-center rounded-full border-none bg-transparent cursor-pointer",
        "text-[var(--md-sys-color-on-surface-variant)]",
        "transition-[background-color] duration-150",
        "hover:bg-[color-mix(in_srgb,var(--md-sys-color-on-surface)_8%,transparent)]",
        "active:bg-[color-mix(in_srgb,var(--md-sys-color-on-surface)_14%,transparent)]",
        "focus-visible:outline-3 focus-visible:outline-[var(--md-sys-color-primary)] focus-visible:outline-offset-2",
        size === 40 ? "h-10 w-10" : "h-12 w-12",
        className,
      )}
      {...props}
    >
      <Icon name={icon} size={24} />
    </button>
  );
}
