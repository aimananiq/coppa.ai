import "server-only";

import { z } from "zod";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// ToyyibPay client — bill creation, payment verification, hash validation
// ---------------------------------------------------------------------------

const SANDBOX_BASE = "https://dev.toyyibpay.com";
const PRODUCTION_BASE = "https://toyyibpay.com";

function baseUrl(): string {
  return process.env.TOYYIBPAY_SANDBOX === "true" ? SANDBOX_BASE : PRODUCTION_BASE;
}

function secretKey(): string {
  const key = process.env.TOYYIBPAY_SECRET_KEY;
  if (!key) throw new Error("TOYYIBPAY_SECRET_KEY is not set");
  return key;
}

function categoryCode(): string {
  const code = process.env.TOYYIBPAY_CATEGORY_CODE;
  if (!code) throw new Error("TOYYIBPAY_CATEGORY_CODE is not set");
  return code;
}

// ---------------------------------------------------------------------------
// createBill
// ---------------------------------------------------------------------------

export const CreateBillParams = z.object({
  billName: z.string().min(1).max(30),
  billDescription: z.string().min(1).max(100),
  /** Amount in cents (e.g. 990 = RM9.90). ToyyibPay expects cents. */
  billAmount: z.number().int().positive(),
  billReturnUrl: z.string().url(),
  billCallbackUrl: z.string().url(),
  billExternalReferenceNo: z.string().min(1).max(100),
  billTo: z.string().min(1),
  billEmail: z.string().email(),
  /** 0 = FPX only, 1 = Credit card only, 2 = both */
  billPaymentChannel: z.number().int().min(0).max(2).default(2),
});
export type CreateBillParams = z.infer<typeof CreateBillParams>;

export interface CreateBillResult {
  billCode: string;
  paymentUrl: string;
}

export async function createBill(params: CreateBillParams): Promise<CreateBillResult> {
  const url = `${baseUrl()}/index.php/api/createBill`;

  const body = new URLSearchParams({
    userSecretKey: secretKey(),
    categoryCode: categoryCode(),
    billName: params.billName,
    billDescription: params.billDescription,
    billPriceSetting: "1", // fixed price
    billPayorInfo: "1", // require payer info
    billAmount: String(params.billAmount),
    billReturnUrl: params.billReturnUrl,
    billCallbackUrl: params.billCallbackUrl,
    billExternalReferenceNo: params.billExternalReferenceNo,
    billTo: params.billTo,
    billEmail: params.billEmail,
    billPhone: "", // optional
    billSplitPayment: "0",
    billSplitPaymentArgs: "",
    billPaymentChannel: String(params.billPaymentChannel),
    billContentEmail: "Thank you for subscribing to coursefile.ai!",
    billChargeToCustomer: "1", // charge FPX fee to customer
    billExpiryDate: "", // no expiry
    billExpiryDays: "3",
  });

  log.info("toyyibpay.create_bill", { billName: params.billName, amount: params.billAmount });

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    log.error("toyyibpay.create_bill_failed", { status: res.status, body: text });
    throw new Error(`ToyyibPay createBill failed: ${res.status}`);
  }

  const json = (await res.json()) as Array<{ BillCode: string }>;
  if (!Array.isArray(json) || json.length === 0 || !json[0]?.BillCode) {
    log.error("toyyibpay.create_bill_unexpected", { json });
    throw new Error("ToyyibPay createBill returned unexpected response");
  }

  const billCode = json[0].BillCode;
  return {
    billCode,
    paymentUrl: `${baseUrl()}/${billCode}`,
  };
}

// ---------------------------------------------------------------------------
// verifyPayment
// ---------------------------------------------------------------------------

export interface BillTransaction {
  billpaymentStatus: string; // "1" success, "2" pending, "3" failed
  billpaymentAmount: string;
  billExternalReferenceNo: string;
  billpaymentInvoiceNo: string;
}

export async function verifyPayment(billCode: string): Promise<BillTransaction[]> {
  const url = `${baseUrl()}/index.php/api/getBillTransactions`;

  const body = new URLSearchParams({
    billCode,
  });

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    log.error("toyyibpay.verify_failed", { status: res.status, body: text });
    throw new Error(`ToyyibPay getBillTransactions failed: ${res.status}`);
  }

  return (await res.json()) as BillTransaction[];
}

// ---------------------------------------------------------------------------
// validateHash — webhook signature check
// ---------------------------------------------------------------------------

export interface WebhookPayload {
  refno: string;
  status: string;
  billcode: string;
  order_id: string;
  amount: string;
  transaction_time?: string;
  msg?: string;
  hash?: string;
}

/**
 * Validate the hash sent in the ToyyibPay callback.
 * Hash = MD5(userSecretKey + status + order_id + refno + "ok")
 */
export async function validateHash(payload: WebhookPayload): Promise<boolean> {
  if (!payload.hash) return false;

  const raw = `${secretKey()}${payload.status}${payload.order_id}${payload.refno}ok`;

  // Use Web Crypto API (available in Node 18+ and Edge runtime)
  const encoder = new TextEncoder();
  const data = encoder.encode(raw);
  const hashBuffer = await crypto.subtle.digest("MD5", data).catch(() => null);

  // Fallback: Node.js crypto for environments where Web Crypto doesn't support MD5
  if (!hashBuffer) {
    const { createHash } = await import("node:crypto");
    const expected = createHash("md5").update(raw).digest("hex");
    return expected === payload.hash;
  }

  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const expected = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  return expected === payload.hash;
}

// ---------------------------------------------------------------------------
// Pricing constants
// ---------------------------------------------------------------------------

/** Prices in cents (sen). */
export const PLAN_PRICES = {
  basic: 990,
  pro: 2990,
} as const;
