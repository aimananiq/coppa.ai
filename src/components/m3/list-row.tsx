import Link from "next/link";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";

interface ListRowProps {
  icon: string;
  primary: string;
  secondary?: string;
  trailing?: React.ReactNode;
  selected?: boolean;
  onClick?: () => void;
  href?: string;
  className?: string;
}

const baseClasses = [
  "flex min-h-[72px] w-full items-center gap-4 px-4 py-2",
  "text-left transition-colors duration-150",
  "focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)] focus-visible:outline-offset-[-2px]",
].join(" ");

export function ListRow({
  icon,
  primary,
  secondary,
  trailing,
  selected,
  onClick,
  href,
  className,
}: ListRowProps) {
  const classes = cn(
    baseClasses,
    selected
      ? "bg-[var(--md-sys-color-secondary-container)]"
      : "hover:bg-[var(--md-sys-color-surface-container-high)]",
    className,
  );

  const content = (
    <>
      {/* Leading icon circle */}
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
        style={{
          backgroundColor: selected
            ? "var(--md-sys-color-primary)"
            : "var(--md-sys-color-surface-container-highest)",
          color: selected
            ? "var(--md-sys-color-on-primary)"
            : "var(--md-sys-color-on-surface-variant)",
        }}
        aria-hidden="true"
      >
        <Icon name={icon} size={20} />
      </div>

      {/* Text block */}
      <div className="flex-1 min-w-0">
        <p
          className={cn(
            "text-[16px] leading-[24px] truncate",
            selected
              ? "font-medium text-[var(--md-sys-color-on-secondary-container)]"
              : "text-[var(--md-sys-color-on-surface)]",
          )}
        >
          {primary}
        </p>
        {secondary && (
          <p className="text-[14px] leading-[20px] text-[var(--md-sys-color-on-surface-variant)] truncate">
            {secondary}
          </p>
        )}
      </div>

      {/* Trailing slot */}
      {trailing && <div className="shrink-0">{trailing}</div>}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={classes}>
        {content}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={classes}>
        {content}
      </button>
    );
  }

  return <div className={classes}>{content}</div>;
}
