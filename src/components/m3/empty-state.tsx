import { cn } from "@/lib/utils";
import { Icon } from "./icon";
import { Button } from "./button";

interface EmptyStateAction {
  label: string;
  onClick?: () => void;
  href?: string;
}

interface EmptyStateProps {
  icon: string;
  title: string;
  description: string;
  action?: EmptyStateAction;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-4 py-16 px-6 text-center",
        className,
      )}
    >
      <Icon
        name={icon}
        size={48}
        className="text-[var(--md-sys-color-on-surface-variant)] opacity-60"
      />
      <div className="flex flex-col gap-1.5">
        <p className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
          {title}
        </p>
        <p className="text-[14px] leading-[20px] text-[var(--md-sys-color-on-surface-variant)] max-w-[320px]">
          {description}
        </p>
      </div>
      {action && (
        <Button
          variant="tonal"
          href={action.href}
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      )}
    </div>
  );
}
