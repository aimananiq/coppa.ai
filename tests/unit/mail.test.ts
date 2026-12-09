import { describe, expect, it } from "vitest";
import { templates } from "@/lib/mail/templates";
import { mailJobSchema } from "@/lib/queue/jobs";

describe("mail templates", () => {
  it("escapes user-controlled values in HTML and keeps the action link", () => {
    const m = templates.invitation("a@b.test", {
      institution: `<script>alert(1)</script> Uni`,
      inviter: `Eve "the" <b>Bold</b>`,
      role: "Lecturer",
      url: "http://localhost:3000/invite/abc",
    });
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
    expect(m.html).toContain('href="http://localhost:3000/invite/abc"');
    expect(m.text).toContain("Accept invitation: http://localhost:3000/invite/abc");
    expect(m.subject).toBe("You're invited to <script>alert(1)</script> Uni on coursefile.ai");
  });

  it("review decision mail includes the comment only when present", () => {
    const withComment = templates.reviewDecided("a@b.test", { title: "Plan", decision: "changes_requested", reviewer: "Lina", comment: "Add synopsis", url: "u" });
    expect(withComment.subject).toBe("Changes requested: Plan");
    expect(withComment.text).toContain("Comment: Add synopsis");
    expect(templates.reviewDecided("a@b.test", { title: "Plan", decision: "approved", reviewer: "Lina", url: "u" }).text).not.toContain("Comment:");
  });

  it("security alerts point to account security", () => {
    const m = templates.securityEvent("a@b.test", { event: "Two-factor authentication was reset", when: "now", actor: "Owen", appUrl: "http://x" });
    expect(m.text).toContain("http://x/account/security");
    expect(m.text).toContain("by Owen");
  });

  it("mail jobs are validated", () => {
    expect(mailJobSchema.safeParse({ to: "not-an-email", subject: "s", text: "t", html: "h" }).success).toBe(false);
    expect(mailJobSchema.safeParse({ to: "a@b.test", subject: "s", text: "t", html: "h" }).success).toBe(true);
  });
});

describe("SMTP transport security", () => {
  it("treats only loopback hosts as exempt from mandatory STARTTLS", async () => {
    const { isLoopback } = await import("@/lib/mail/transport");
    expect(isLoopback("127.0.0.1")).toBe(true);
    expect(isLoopback("localhost")).toBe(true);
    expect(isLoopback("smtp.example.com")).toBe(false);
    expect(isLoopback("127.0.0.1.evil.com")).toBe(false);
    expect(isLoopback(undefined)).toBe(false);
  });
});
