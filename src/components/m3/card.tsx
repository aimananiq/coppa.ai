import { cn } from "@/lib/utils";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "filled" | "outlined";
}

export function Card({ variant = "filled", className, children, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-[12px] p-4",
        variant === "filled"
          ? "bg-[var(--md-sys-color-surface-container)]"
          : "bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
