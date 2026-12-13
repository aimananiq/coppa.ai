import "server-only";

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { listVouchers } from "@/lib/payment/vouchers";
import { VoucherManager } from "./voucher-manager";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Vouchers — Admin" };

export default async function VouchersPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createServiceClient() as any;
  const vouchers = await listVouchers(db);

  return (
    <div className="grid gap-8 max-w-6xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          Vouchers
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Create and manage voucher codes for subscription access.
        </p>
      </div>

      <VoucherManager initialVouchers={vouchers} />
    </div>
  );
}
