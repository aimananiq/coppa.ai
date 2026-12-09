import nodemailer, { type Transporter } from "nodemailer";
import { log } from "@/lib/log";
import type { MailMessage } from "./templates";

/** True when SMTP is configured (locally: Mailpit from `pnpm setup:local`). */
export function mailEnabled(): boolean {
  return Boolean(process.env.SMTP_HOST);
}

export function isLoopback(host: string | undefined): boolean {
  return !!host && /^(localhost|127\.\d+\.\d+\.\d+|::1)$/.test(host);
}

let transporter: Transporter | null = null;
function transport(): Transporter {
  transporter ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    // Never send credentials in clear text: STARTTLS is mandatory except for a local relay (e.g. Mailpit).
    requireTLS: process.env.SMTP_SECURE !== "true" && !isLoopback(process.env.SMTP_HOST),
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } : undefined,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
  });
  return transporter;
}

/** Send now (used by the worker and as fallback). Returns false when mail is not configured. */
export async function deliver(message: MailMessage): Promise<boolean> {
  if (!mailEnabled()) {
    log.info("mail.disabled", { subject: message.subject });
    return false;
  }
  await transport().sendMail({
    from: process.env.MAIL_FROM ?? "coursefile.ai <no-reply@coursefile.ai>",
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
  log.info("mail.sent", { subject: message.subject });
  return true;
}
