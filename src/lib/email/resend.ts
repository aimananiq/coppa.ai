import "server-only";

import { log } from "@/lib/log";

export async function sendPaymentReceipt(params: {
  to: string;
  invoiceNumber: string;
  planName: string;
  amount: string;
  currency: string;
  date: string;
  pdfBuffer?: Buffer;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    log.warn("email.resend_not_configured", { invoiceNumber: params.invoiceNumber });
    return;
  }

  const attachments = params.pdfBuffer
    ? [{ filename: `${params.invoiceNumber}.pdf`, content: params.pdfBuffer.toString("base64") }]
    : [];

  const body = {
    from: "coursefile.ai <receipts@coursefile.ai>",
    to: [params.to],
    subject: `coursefile.ai — Payment Receipt ${params.invoiceNumber}`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1a1a2e;">Payment Receipt</h2>
        <p>Thank you for your payment.</p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
          <tr><td style="padding: 8px 0; color: #666;">Plan</td><td style="padding: 8px 0; font-weight: 600;">${params.planName}</td></tr>
          <tr><td style="padding: 8px 0; color: #666;">Amount</td><td style="padding: 8px 0; font-weight: 600;">${params.currency} ${params.amount}</td></tr>
          <tr><td style="padding: 8px 0; color: #666;">Date</td><td style="padding: 8px 0;">${params.date}</td></tr>
          <tr><td style="padding: 8px 0; color: #666;">Invoice</td><td style="padding: 8px 0;">${params.invoiceNumber}</td></tr>
        </table>
        <p style="color: #666; font-size: 13px;">This is an automated receipt from coursefile.ai.</p>
      </div>
    `,
    attachments,
  };

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      log.error("email.resend_failed", { status: res.status, text, invoiceNumber: params.invoiceNumber });
    } else {
      log.info("email.receipt_sent", { to: params.to, invoiceNumber: params.invoiceNumber });
    }
  } catch (err) {
    log.error("email.resend_error", { err, invoiceNumber: params.invoiceNumber });
  }
}
