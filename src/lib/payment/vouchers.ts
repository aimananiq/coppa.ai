import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tier } from "@/lib/tenant/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type VoucherStatus = "active" | "disabled";

export interface Voucher {
  id: string;
  code: string;
  tier: "basic" | "pro";
  durationDays: number | null;
  maxUses: number | null;
  usesCount: number;
  label: string;
  status: VoucherStatus;
  validUntil: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface VoucherRedemption {
  id: string;
  voucherId: string;
  institutionId: string;
  userId: string;
  subscriptionId: string | null;
  redeemedAt: string;
}

export type ValidationResult =
  | { valid: true }
  | { valid: false; reason: "voucher_invalid" | "voucher_expired" | "voucher_used" | "already_redeemed" };

// ---------------------------------------------------------------------------
// Pure helpers — no "server-only" so they can be unit-tested
// ---------------------------------------------------------------------------

/**
 * Validates a voucher without any DB calls.
 * Checks (in order): status active, not expired, usage limit, not already redeemed.
 */
export function validateVoucher(
  voucher: Voucher,
  alreadyRedeemedByInstitution: boolean,
  now: Date = new Date(),
): ValidationResult {
  if (voucher.status !== "active") {
    return { valid: false, reason: "voucher_invalid" };
  }

  if (voucher.validUntil !== null && now > new Date(voucher.validUntil)) {
    return { valid: false, reason: "voucher_expired" };
  }

  if (voucher.maxUses !== null && voucher.usesCount >= voucher.maxUses) {
    return { valid: false, reason: "voucher_used" };
  }

  if (alreadyRedeemedByInstitution) {
    return { valid: false, reason: "already_redeemed" };
  }

  return { valid: true };
}

/** Safe alphanumeric charset — excludes I, O, 0, 1 to avoid visual confusion. */
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

/** Generates a cryptographically random 8-character voucher code. */
export function generateCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => CODE_CHARS[b % CODE_CHARS.length])
    .join("");
}

/**
 * Returns the Date at which a voucher period ends.
 * null durationDays means "unlimited" → 2099-12-31T23:59:59Z.
 */
export function voucherPeriodEnd(durationDays: number | null, from: Date = new Date()): Date {
  if (durationDays === null) {
    // Use noon UTC so getFullYear() returns 2099 in all timezones up to UTC+12
    return new Date(Date.UTC(2099, 11, 31, 12, 0, 0));
  }
  const d = new Date(from.getTime());
  d.setUTCDate(d.getUTCDate() + durationDays);
  return d;
}

// ---------------------------------------------------------------------------
// Private row mappers
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySupabase = SupabaseClient<any, any, any>;

function rowToVoucher(row: Record<string, unknown>): Voucher {
  return {
    id: row["id"] as string,
    code: row["code"] as string,
    tier: row["tier"] as "basic" | "pro",
    durationDays: (row["duration_days"] as number | null) ?? null,
    maxUses: (row["max_uses"] as number | null) ?? null,
    usesCount: (row["uses_count"] as number) ?? 0,
    label: (row["label"] as string) ?? "",
    status: (row["status"] as VoucherStatus) ?? "active",
    validUntil: (row["valid_until"] as string | null) ?? null,
    createdBy: row["created_by"] as string,
    createdAt: row["created_at"] as string,
    updatedAt: row["updated_at"] as string,
  };
}

function rowToRedemption(row: Record<string, unknown>): VoucherRedemption {
  return {
    id: row["id"] as string,
    voucherId: row["voucher_id"] as string,
    institutionId: row["institution_id"] as string,
    userId: row["user_id"] as string,
    subscriptionId: (row["subscription_id"] as string | null) ?? null,
    redeemedAt: row["redeemed_at"] as string,
  };
}

// ---------------------------------------------------------------------------
// DB operations
// ---------------------------------------------------------------------------

/** Case-insensitive lookup by code. Returns null if not found. */
export async function findVoucherByCode(
  supabase: AnySupabase,
  code: string,
): Promise<Voucher | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("vouchers")
    .select("*")
    .ilike("code", code.trim())
    .maybeSingle();

  if (error) throw new Error(`Failed to find voucher: ${error.message}`);
  if (!data) return null;
  return rowToVoucher(data as Record<string, unknown>);
}

/** Returns true if the given institution has already redeemed this voucher. */
export async function hasRedeemed(
  supabase: AnySupabase,
  voucherId: string,
  institutionId: string,
): Promise<boolean> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { count, error } = await (supabase as any)
    .from("voucher_redemptions")
    .select("*", { count: "exact", head: true })
    .eq("voucher_id", voucherId)
    .eq("institution_id", institutionId);

  if (error) throw new Error(`Failed to check redemption: ${error.message}`);
  return (count ?? 0) > 0;
}

/** Inserts a redemption row and increments the voucher's uses_count via RPC. */
export async function recordRedemption(
  supabase: AnySupabase,
  data: Omit<VoucherRedemption, "id" | "redeemedAt">,
): Promise<VoucherRedemption> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: row, error } = await (supabase as any)
    .from("voucher_redemptions")
    .insert({
      voucher_id: data.voucherId,
      institution_id: data.institutionId,
      user_id: data.userId,
      subscription_id: data.subscriptionId ?? null,
    })
    .select("*")
    .single();

  if (error) throw new Error(`Failed to record redemption: ${error.message}`);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: rpcError } = await (supabase as any).rpc("increment_voucher_uses", {
    p_voucher_id: data.voucherId,
  });

  if (rpcError) throw new Error(`Failed to increment voucher uses: ${rpcError.message}`);

  return rowToRedemption(row as Record<string, unknown>);
}

/** Returns all vouchers, newest first. */
export async function listVouchers(supabase: AnySupabase): Promise<Voucher[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("vouchers")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Failed to list vouchers: ${error.message}`);
  return ((data as Record<string, unknown>[]) ?? []).map(rowToVoucher);
}

/** Inserts a new voucher, uppercasing the code. */
export async function createVoucher(
  supabase: AnySupabase,
  data: Omit<Voucher, "id" | "usesCount" | "createdAt" | "updatedAt">,
): Promise<Voucher> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: row, error } = await (supabase as any)
    .from("vouchers")
    .insert({
      code: data.code.toUpperCase(),
      tier: data.tier,
      duration_days: data.durationDays,
      max_uses: data.maxUses,
      label: data.label,
      status: data.status,
      valid_until: data.validUntil,
      created_by: data.createdBy,
    })
    .select("*")
    .single();

  if (error) throw new Error(`Failed to create voucher: ${error.message}`);
  return rowToVoucher(row as Record<string, unknown>);
}

/** Updates the status of a voucher (active ↔ disabled). */
export async function updateVoucherStatus(
  supabase: AnySupabase,
  voucherId: string,
  status: VoucherStatus,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("vouchers")
    .update({ status })
    .eq("id", voucherId);

  if (error) throw new Error(`Failed to update voucher status: ${error.message}`);
}

/** Returns all redemptions for a voucher, newest first. */
export async function listRedemptions(
  supabase: AnySupabase,
  voucherId: string,
): Promise<VoucherRedemption[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("voucher_redemptions")
    .select("*")
    .eq("voucher_id", voucherId)
    .order("redeemed_at", { ascending: false });

  if (error) throw new Error(`Failed to list redemptions: ${error.message}`);
  return ((data as Record<string, unknown>[]) ?? []).map(rowToRedemption);
}
