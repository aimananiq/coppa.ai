import Link from "next/link";
import { cn } from "@/lib/utils";

function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="8" fill="var(--md-sys-color-primary)" />
      {/* Document stack — 3 overlapping pages */}
      <rect x="9" y="7" width="14" height="18" rx="2" fill="var(--md-sys-color-on-primary)" fillOpacity="0.25" />
      <rect x="10.5" y="8.5" width="14" height="18" rx="2" fill="var(--md-sys-color-on-primary)" fillOpacity="0.5" />
      <rect x="12" y="10" width="14" height="18" rx="2" fill="var(--md-sys-color-on-primary)" />
      {/* Check mark */}
      <path
        d="M17 19l2 2 4-4"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      {/* Lines representing content */}
      <line x1="15" y1="14" x2="23" y2="14" stroke="var(--md-sys-color-primary)" strokeWidth="1.5" strokeLinecap="round" opacity="0.4" />
      <line x1="15" y1="17" x2="20" y2="17" stroke="var(--md-sys-color-primary)" strokeWidth="1.5" strokeLinecap="round" opacity="0.4" />
    </svg>
  );
}

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2.5 no-underline", className)}>
      <LogoMark />
      <span className="text-[18px] leading-[24px] font-medium tracking-tight text-[var(--md-sys-color-on-surface)]">
        coursefile<span className="text-[var(--md-sys-color-primary)]">.ai</span>
      </span>
    </Link>
  );
}

export { LogoMark };
