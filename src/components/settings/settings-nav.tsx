"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const GROUPS = [
  {
    label: "General",
    items: [
      { label: "Overview", href: "/workspace/settings" },
      { label: "Members", href: "/workspace/settings/members" },
      { label: "Subscription", href: "/workspace/settings/subscription" },
    ],
  },
  {
    label: "Integrations",
    items: [
      { label: "AI", href: "/workspace/settings/ai" },
      { label: "WhatsApp", href: "/workspace/settings/whatsapp" },
      { label: "Drive", href: "/workspace/settings/drive" },
    ],
  },
  {
    label: "Academic",
    items: [
      { label: "Rulesets", href: "/workspace/settings/rulesets" },
      { label: "Templates", href: "/workspace/settings/templates" },
      { label: "Knowledge", href: "/workspace/settings/knowledge" },
    ],
  },
  {
    label: "Security",
    items: [
      { label: "Audit", href: "/workspace/settings/audit" },
      { label: "Security", href: "/account/security" },
    ],
  },
  {
    label: "Support",
    items: [
      { label: "Help & FAQ", href: "/workspace/settings/help" },
    ],
  },
] as const;

export function SettingsNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Settings navigation" className="grid content-start gap-1">
      {GROUPS.map((group) => (
        <div key={group.label} className="mb-2">
          <p className="px-4 pb-1 pt-2 text-[11px] font-medium uppercase tracking-[0.8px] text-[var(--md-sys-color-on-surface-variant)]">
            {group.label}
          </p>
          {group.items.map((item) => {
            const isActive =
              item.href === "/workspace/settings"
                ? pathname === "/workspace/settings"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2 rounded-full px-4 py-2 text-[14px] font-medium leading-[20px] transition-colors",
                  isActive
                    ? "bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]"
                    : "text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)]",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
