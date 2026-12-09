"use client";

import { useSearchParams } from "next/navigation";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";

export function PaymentBanner() {
  const params = useSearchParams();
  const payment = params.get("payment");

  if (payment !== "complete") return null;

  return (
    <Card variant="filled" className="p-4 flex items-start gap-3" style={{
      backgroundColor: "color-mix(in srgb, var(--md-sys-color-tertiary-container) 60%, transparent)",
    }}>
      <Icon name="check_circle" size={24} className="shrink-0 text-[var(--md-sys-color-tertiary)]" />
      <div>
        <p className="text-[14px] font-medium text-[var(--md-sys-color-on-tertiary-container)]">
          Payment received
        </p>
        <p className="text-[12px] text-[var(--md-sys-color-on-tertiary-container)]">
          Your subscription has been upgraded. It may take a moment to reflect.
        </p>
      </div>
    </Card>
  );
}
