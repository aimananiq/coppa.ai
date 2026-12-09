import { cn } from "@/lib/utils";
import { Icon } from "./icon";

interface StepperProps {
  steps: string[];
  current: number;
  className?: string;
}

export function Stepper({ steps, current, className }: StepperProps) {
  return (
    <div className={cn("flex items-center", className)} aria-label="Progress steps">
      {steps.map((step, index) => {
        const isDone = index < current;
        const isCurrent = index === current;
        const isUpcoming = index > current;
        const isLast = index === steps.length - 1;

        return (
          <div key={index} className="flex flex-1 items-center last:flex-none">
            {/* Step circle + label */}
            <div className="flex flex-col items-center gap-1.5">
              <div
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-medium",
                  isDone || isCurrent
                    ? "bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]"
                    : "border-2 border-[var(--md-sys-color-outline)] bg-transparent text-[var(--md-sys-color-on-surface-variant)]",
                )}
                aria-label={`Step ${index + 1}: ${step}${isDone ? " (completed)" : isCurrent ? " (current)" : ""}`}
              >
                {isDone ? (
                  <Icon name="check" size={18} />
                ) : (
                  <span>{index + 1}</span>
                )}
              </div>
              <span
                className={cn(
                  "text-[12px] leading-[16px] tracking-[0.4px] whitespace-nowrap",
                  isCurrent
                    ? "font-medium text-[var(--md-sys-color-primary)]"
                    : isDone
                    ? "text-[var(--md-sys-color-on-surface)]"
                    : "text-[var(--md-sys-color-on-surface-variant)]",
                )}
              >
                {step}
              </span>
            </div>

            {/* Connecting line */}
            {!isLast && (
              <div className="mb-5 flex-1 px-2">
                <div
                  className={cn(
                    "h-[2px] w-full rounded-full",
                    index < current
                      ? "bg-[var(--md-sys-color-primary)]"
                      : "bg-[var(--md-sys-color-outline-variant)]",
                  )}
                  aria-hidden="true"
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
