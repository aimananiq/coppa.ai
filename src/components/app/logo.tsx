import Link from "next/link";
import { Icon } from "@/components/m3/icon";
import { cn } from "@/lib/utils";

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2 font-semibold tracking-tight", className)}>
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
        <Icon name="school" size={18} aria-hidden />
      </span>
      <span>
        coursefile<span className="text-primary">.ai</span>
      </span>
    </Link>
  );
}
