import Link from "next/link";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";

interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface BreadcrumbProps {
  items: BreadcrumbItem[];
  className?: string;
}

export function Breadcrumb({ items, className }: BreadcrumbProps) {
  return (
    <nav aria-label="Breadcrumb" className={cn("flex items-center", className)}>
      <ol className="flex items-center gap-0.5">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={index} className="flex items-center gap-0.5">
              {isLast ? (
                <span
                  aria-current="page"
                  className="text-[14px] leading-[20px] font-medium text-[var(--md-sys-color-on-surface)] truncate max-w-[200px]"
                >
                  {item.label}
                </span>
              ) : item.href ? (
                <Link
                  href={item.href}
                  className="text-[14px] leading-[20px] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-primary)] transition-colors duration-150 truncate max-w-[160px]"
                >
                  {item.label}
                </Link>
              ) : (
                <span className="text-[14px] leading-[20px] text-[var(--md-sys-color-on-surface-variant)] truncate max-w-[160px]">
                  {item.label}
                </span>
              )}
              {!isLast && (
                <Icon
                  name="chevron_right"
                  size={18}
                  className="shrink-0 text-[var(--md-sys-color-on-surface-variant)]"
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
