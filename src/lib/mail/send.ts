import "server-only";
import { log } from "@/lib/log";
import { enqueueMail } from "@/lib/queue/queues";
import { mailJobSchema } from "@/lib/queue/jobs";
import { deliver, mailEnabled } from "./transport";
import type { MailMessage } from "./templates";

/**
 * Queue an email (worker sends with retries); if the queue is unavailable, send inline.
 * Never throws: email is a notification channel, not part of the transaction.
 */
export async function sendMail(message: MailMessage): Promise<void> {
  if (!mailEnabled()) {
    log.info("mail.disabled", { subject: message.subject });
    return;
  }
  // Validate once, before either path (queue or inline fallback) (P6-L4c).
  if (!mailJobSchema.safeParse(message).success) {
    log.error("mail.invalid", { subject: message.subject.slice(0, 80) });
    return;
  }
  try {
    await enqueueMail(message);
  } catch {
    try {
      await deliver(message);
    } catch (err) {
      log.error("mail.failed", { err, subject: message.subject });
    }
  }
}
