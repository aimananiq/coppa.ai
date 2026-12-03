/** Email templates: plain text + minimal escaped HTML. Never include secrets beyond the one link a message is for. */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function render(to: string, subject: string, paragraphs: string[], action?: { label: string; url: string }): MailMessage {
  const footer = "You received this email because of activity on your Coursefile.ai account.";
  const text = [...paragraphs, ...(action ? [`${action.label}: ${action.url}`] : []), "", footer].join("\n\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#1f2340;max-width:560px">
${paragraphs.map((p) => `<p>${esc(p)}</p>`).join("\n")}
${action ? `<p><a href="${esc(action.url)}" style="background:#33358f;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${esc(action.label)}</a></p><p style="font-size:12px;color:#666">Or copy this link: ${esc(action.url)}</p>` : ""}
<hr style="border:none;border-top:1px solid #ddd"><p style="font-size:12px;color:#666">${esc(footer)}</p>
</body></html>`;
  return { to, subject, text, html };
}

export const templates = {
  invitation: (to: string, p: { institution: string; inviter: string; role: string; url: string }) =>
    render(
      to,
      `You're invited to ${p.institution} on Coursefile.ai`,
      [`${p.inviter} invited you to join ${p.institution} on Coursefile.ai as ${p.role}.`, "The invitation link works once and expires in 14 days. Sign in or create an account with this email address to accept."],
      { label: "Accept invitation", url: p.url },
    ),
  securityEvent: (to: string, p: { event: string; when: string; actor?: string; appUrl: string }) =>
    render(
      to,
      `Security alert: ${p.event}`,
      [
        `${p.event} on your Coursefile.ai account at ${p.when}${p.actor ? ` by ${p.actor}` : ""}.`,
        "If this was you, no action is needed. If not, sign in, review Account security, and contact your institution's administrator immediately.",
      ],
      { label: "Review account security", url: `${p.appUrl}/account/security` },
    ),
  reviewRequested: (to: string, p: { title: string; author: string; institution: string; url: string }) =>
    render(to, `Review requested: ${p.title}`, [`${p.author} submitted “${p.title}” for review in ${p.institution}.`], { label: "Open document", url: p.url }),
  reviewDecided: (to: string, p: { title: string; decision: string; reviewer: string; comment?: string | null; url: string }) =>
    render(
      to,
      `${p.decision === "approved" ? "Approved" : "Changes requested"}: ${p.title}`,
      [
        `${p.reviewer} ${p.decision === "approved" ? "approved" : "requested changes to"} “${p.title}”.`,
        ...(p.comment ? [`Comment: ${p.comment}`] : []),
      ],
      { label: "Open document", url: p.url },
    ),
};
