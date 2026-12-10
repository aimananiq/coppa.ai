import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tier } from "@/lib/tenant/types";

// ---------------------------------------------------------------------------
// Invoice module — sequential numbering, CRUD, and paginated list
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySupabase = SupabaseClient<any, any, any>;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Invoice {
  id: string;
  institutionId: string;
  paymentId: string;
  invoiceNumber: string;
  amount: number;
  currency: string;
  tier: Tier;
  periodStart: string;
  periodEnd: string;
  pdfPath: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Pure helpers — no "server-only" so they can be unit-tested
// ---------------------------------------------------------------------------

/**
 * Format an invoice number as `INV-{YYYY}-{NNNN}` where the sequence is
 * zero-padded to 4 digits.
 *
 * @example formatInvoiceNumber(1, 2026) // "INV-2026-0001"
 */
export function formatInvoiceNumber(seq: number, year: number): string {
  return `INV-${year}-${String(seq).padStart(4, "0")}`;
}

// ---------------------------------------------------------------------------
// Private row mapper
// ---------------------------------------------------------------------------

function rowToInvoice(row: Record<string, unknown>): Invoice {
  return {
    id: row["id"] as string,
    institutionId: row["institution_id"] as string,
    paymentId: row["payment_id"] as string,
    invoiceNumber: row["invoice_number"] as string,
    amount: row["amount"] as number,
    currency: row["currency"] as string,
    tier: (row["tier"] as Tier) ?? "free",
    periodStart: row["period_start"] as string,
    periodEnd: row["period_end"] as string,
    pdfPath: (row["pdf_path"] as string | null) ?? null,
    createdAt: row["created_at"] as string,
  };
}

// ---------------------------------------------------------------------------
// Invoice number generation
// ---------------------------------------------------------------------------

/**
 * Advance the `invoice_seq` Postgres sequence and return the formatted number.
 * Falls back to a timestamp-based number if the RPC call fails.
 */
export async function nextInvoiceNumber(supabase: AnySupabase): Promise<string> {
  const year = new Date().getFullYear();

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc("nextval_text", {
      seq_name: "invoice_seq",
    });

    if (error) throw new Error(error.message);

    // The RPC returns a text representation of the bigint sequence value
    const seq = Number(data as string);
    return formatInvoiceNumber(seq, year);
  } catch {
    // Fallback: use a timestamp-derived number to avoid blocking the invoice
    const fallbackSeq = Date.now() % 100_000;
    return formatInvoiceNumber(fallbackSeq, year);
  }
}

// ---------------------------------------------------------------------------
// DB operations
// ---------------------------------------------------------------------------

/**
 * Create a new invoice record.  The `invoice_number` is auto-generated via the
 * Postgres `invoice_seq` sequence.
 */
export async function createInvoice(
  supabase: AnySupabase,
  data: {
    institutionId: string;
    paymentId: string;
    amount: number;
    currency: string;
    tier: Tier;
    periodStart: string;
    periodEnd: string;
    pdfPath?: string | null;
  },
): Promise<Invoice> {
  const invoiceNumber = await nextInvoiceNumber(supabase);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: inserted, error } = await (supabase as any)
    .from("invoices")
    .insert({
      institution_id: data.institutionId,
      payment_id: data.paymentId,
      invoice_number: invoiceNumber,
      amount: data.amount,
      currency: data.currency,
      tier: data.tier,
      period_start: data.periodStart,
      period_end: data.periodEnd,
      pdf_path: data.pdfPath ?? null,
    })
    .select("*")
    .single();

  if (error) throw new Error(`Failed to create invoice: ${error.message}`);
  return rowToInvoice(inserted as Record<string, unknown>);
}

/**
 * Update the PDF path for an invoice once the PDF has been generated and stored.
 */
export async function updateInvoicePdf(
  supabase: AnySupabase,
  invoiceId: string,
  pdfPath: string,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("invoices")
    .update({ pdf_path: pdfPath })
    .eq("id", invoiceId);

  if (error) throw new Error(`Failed to update invoice PDF: ${error.message}`);
}

/**
 * Paginated list of invoices for an institution, newest first.
 */
export async function listInvoices(
  supabase: AnySupabase,
  institutionId: string,
  { page = 1, limit = 20 }: { page?: number; limit?: number } = {},
): Promise<{ data: Invoice[]; total: number }> {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: rows, error, count } = await (supabase as any)
    .from("invoices")
    .select("*", { count: "exact" })
    .eq("institution_id", institutionId)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw new Error(`Failed to list invoices: ${error.message}`);

  return {
    data: ((rows ?? []) as Record<string, unknown>[]).map(rowToInvoice),
    total: count ?? 0,
  };
}
