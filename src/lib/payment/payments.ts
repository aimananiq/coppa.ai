import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

// ---------------------------------------------------------------------------
// Payment Records — idempotent insert, list, and reference helpers
// ---------------------------------------------------------------------------

export interface PaymentRecord {
  id: string;
  institutionId: string;
  subscriptionId: string | null;
  hitpayPaymentId: string;
  amount: number;
  currency: string;
  status: string;
  paymentMethod: string | null;
  referenceNumber: string | null;
  metadata: Record<string, unknown> | null;
  paidAt: string | null;
  createdAt: string;
}

export interface ParsedReference {
  institutionId: string;
  tier: string;
  channel: "web" | "whatsapp";
  timestamp: string;
}

// ---------------------------------------------------------------------------
// Reference helpers
// ---------------------------------------------------------------------------

/** Build a payment reference string: `{institutionId}:{tier}:{channel}:{now}` */
export function buildReference(
  institutionId: string,
  tier: string,
  channel: "web" | "whatsapp",
): string {
  return `${institutionId}:${tier}:${channel}:${Date.now()}`;
}

/**
 * Parse a payment reference.
 * Accepts the new 4-part format `inst:tier:channel:ts` and the legacy 3-part
 * format `inst:tier:ts` (defaults channel to "web").
 * Returns null for anything else.
 */
export function parseReference(ref: string): ParsedReference | null {
  const parts = ref.split(":");

  if (parts.length === 4) {
    const [institutionId, tier, channelRaw, timestamp] = parts as [
      string,
      string,
      string,
      string,
    ];
    if (!institutionId || !tier || !channelRaw || !timestamp) return null;
    const channel =
      channelRaw === "whatsapp"
        ? "whatsapp"
        : channelRaw === "web"
          ? "web"
          : null;
    if (!channel) return null;
    return { institutionId, tier, channel, timestamp };
  }

  if (parts.length === 3) {
    const [institutionId, tier, timestamp] = parts as [string, string, string];
    if (!institutionId || !tier || !timestamp) return null;
    return { institutionId, tier, channel: "web", timestamp };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Row mapper
// ---------------------------------------------------------------------------

function rowToPayment(row: Record<string, unknown>): PaymentRecord {
  return {
    id: row["id"] as string,
    institutionId: row["institution_id"] as string,
    subscriptionId: (row["subscription_id"] as string | null) ?? null,
    hitpayPaymentId: row["hitpay_payment_id"] as string,
    amount: row["amount"] as number,
    currency: row["currency"] as string,
    status: row["status"] as string,
    paymentMethod: (row["payment_method"] as string | null) ?? null,
    referenceNumber: (row["reference_number"] as string | null) ?? null,
    metadata: (row["metadata"] as Record<string, unknown> | null) ?? null,
    paidAt: (row["paid_at"] as string | null) ?? null,
    createdAt: row["created_at"] as string,
  };
}

// ---------------------------------------------------------------------------
// DB operations
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySupabase = SupabaseClient<any, any, any>;

/**
 * Idempotent insert: if a record with the same `hitpay_payment_id` already
 * exists, return the existing row instead of inserting a duplicate.
 */
export async function createPaymentRecord(
  supabase: AnySupabase,
  data: {
    institutionId: string;
    subscriptionId?: string | null;
    hitpayPaymentId: string;
    amount: number;
    currency: string;
    status: string;
    paymentMethod?: string | null;
    referenceNumber?: string | null;
    metadata?: Record<string, unknown> | null;
    paidAt?: string | null;
  },
): Promise<PaymentRecord> {
  // Check for existing record first (idempotency guard)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: existing, error: lookupError } = await (supabase as any)
    .from("payments")
    .select("*")
    .eq("hitpay_payment_id", data.hitpayPaymentId)
    .maybeSingle();

  if (lookupError) throw new Error(lookupError.message);
  if (existing) return rowToPayment(existing as Record<string, unknown>);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: inserted, error: insertError } = await (supabase as any)
    .from("payments")
    .insert({
      institution_id: data.institutionId,
      subscription_id: data.subscriptionId ?? null,
      hitpay_payment_id: data.hitpayPaymentId,
      amount: data.amount,
      currency: data.currency,
      status: data.status,
      payment_method: data.paymentMethod ?? null,
      reference_number: data.referenceNumber ?? null,
      metadata: data.metadata ?? null,
      paid_at: data.paidAt ?? null,
    })
    .select("*")
    .single();

  if (insertError) throw new Error(insertError.message);
  return rowToPayment(inserted as Record<string, unknown>);
}

/**
 * Paginated list of payments for an institution, newest first.
 */
export async function listPayments(
  supabase: AnySupabase,
  institutionId: string,
  { page = 1, limit = 20 }: { page?: number; limit?: number } = {},
): Promise<{ data: PaymentRecord[]; total: number }> {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: rows, error, count } = await (supabase as any)
    .from("payments")
    .select("*", { count: "exact" })
    .eq("institution_id", institutionId)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw new Error(error.message);

  return {
    data: ((rows ?? []) as Record<string, unknown>[]).map(rowToPayment),
    total: count ?? 0,
  };
}
