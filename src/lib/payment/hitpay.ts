import "server-only";

import crypto from "node:crypto";

// ---------------------------------------------------------------------------
// HitPay client — payment request creation and webhook verification
// ---------------------------------------------------------------------------

const SANDBOX_URL = "https://api.sandbox.hit-pay.com/v1";
const PROD_URL = "https://api.hit-pay.com/v1";

function baseUrl(): string {
  return process.env.HITPAY_SANDBOX === "true" ? SANDBOX_URL : PROD_URL;
}

function apiKey(): string {
  const key = process.env.HITPAY_API_KEY;
  if (!key) throw new Error("HITPAY_API_KEY not configured");
  return key;
}

function salt(): string {
  const s = process.env.HITPAY_SALT;
  if (!s) throw new Error("HITPAY_SALT not configured");
  return s;
}

// ---------------------------------------------------------------------------
// Pricing constants
// ---------------------------------------------------------------------------

export const PLAN_PRICES: Record<string, { amount: string; label: string }> = {
  basic: { amount: "9.90", label: "Basic Plan" },
  pro: { amount: "29.90", label: "Pro Plan" },
};

// ---------------------------------------------------------------------------
// createPaymentRequest
// ---------------------------------------------------------------------------

export async function createPaymentRequest(params: {
  amount: string;
  currency: string;
  email: string;
  name: string;
  purpose: string;
  referenceNumber: string;
  redirectUrl: string;
}): Promise<{ id: string; url: string }> {
  const body = new URLSearchParams({
    amount: params.amount,
    currency: params.currency,
    email: params.email,
    name: params.name,
    purpose: params.purpose,
    reference_number: params.referenceNumber,
    redirect_url: params.redirectUrl,
    "payment_methods[]": "fpx",
  });
  // Add card as second payment method
  body.append("payment_methods[]", "card");

  const res = await fetch(`${baseUrl()}/payment-requests`, {
    method: "POST",
    headers: {
      "X-BUSINESS-API-KEY": apiKey(),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HitPay error (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { id: string; url: string };
  return { id: data.id, url: data.url };
}

// ---------------------------------------------------------------------------
// verifyWebhook — HMAC-SHA256 signature check
// ---------------------------------------------------------------------------

export function verifyWebhook(rawBody: string, signature: string): boolean {
  const computed = crypto.createHmac("sha256", salt()).update(rawBody).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(signature));
}

// ---------------------------------------------------------------------------
// createRecurringBilling — set up card tokenisation for auto-renewal
// ---------------------------------------------------------------------------

export async function createRecurringBilling(params: {
  amount: string;
  currency: string;
  customerEmail: string;
  customerName: string;
  name: string;
  redirectUrl: string;
}): Promise<{ id: string; url: string }> {
  const body = new URLSearchParams({
    name: params.name,
    amount: params.amount,
    currency: params.currency,
    customer_email: params.customerEmail,
    customer_name: params.customerName,
    "payment_methods[]": "card",
    cycle: "monthly",
    redirect_url: params.redirectUrl,
    save_payment_method: "true",
    generate_direct_link: "true",
  });

  const res = await fetch(`${baseUrl()}/recurring-billing`, {
    method: "POST",
    headers: {
      "X-BUSINESS-API-KEY": apiKey(),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HitPay recurring error (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { id: string; url: string };
  return { id: data.id, url: data.url };
}

// ---------------------------------------------------------------------------
// cancelRecurring — cancel an active recurring billing
// ---------------------------------------------------------------------------

export async function cancelRecurring(recurringId: string): Promise<void> {
  const res = await fetch(`${baseUrl()}/recurring-billing/${recurringId}/cancel`, {
    method: "POST",
    headers: { "X-BUSINESS-API-KEY": apiKey() },
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HitPay cancel error (${res.status}): ${text}`);
  }
}
