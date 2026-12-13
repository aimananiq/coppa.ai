import Link from "next/link";
import { Icon } from "@/components/m3/icon";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav-drawer";

export type { NavItem };

interface NavBarProps {
  items: NavItem[];
}

export function NavBar({ items }: NavBarProps) {
  // Nav bar supports max 5 items
  const visibleItems = items.slice(0, 5);

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 flex h-20 items-center justify-around px-2"
      style={{ background: "var(--md-sys-color-surface-container)" }}
      aria-label="Main navigation"
    >
      {visibleItems.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "flex flex-col items-center gap-1 flex-1 py-2",
            "transition-colors duration-150",
            "focus-visible:outline-3 focus-visible:outline-offset-2",
            item.active
              ? "text-[var(--md-sys-color-on-secondary-container)]"
              : "text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]",
          )}
        >
          {/* 64x32 pill indicator on active icon */}
          <div
            className={cn(
              "flex h-8 w-16 items-center justify-center rounded-full",
              "transition-colors duration-150",
              item.active
                ? "bg-[var(--md-sys-color-secondary-container)]"
                : "hover-overlay",
            )}
          >
            <Icon name={item.icon} size={24} fill={item.active} />
          </div>
          <span className="text-[12px] leading-4 font-medium">{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}
