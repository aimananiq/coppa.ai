import { afterEach, describe, expect, it, vi } from "vitest";
import { log } from "@/lib/log";
import { buildCsp } from "@/lib/security/csp";

describe("structured log", () => {
  afterEach(() => vi.restoreAllMocks());
  it("emits one JSON line with level, message, fields and a serialised error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    log.error("x.failed", { jobId: "j1", err: new Error("boom") });
    const entry = JSON.parse(spy.mock.calls[0]![0] as string);
    expect(entry).toMatchObject({ level: "error", msg: "x.failed", jobId: "j1", err: { name: "Error", message: "boom" } });
    expect(entry.time).toMatch(/^\d{4}-/);
  });
});

describe("CSP builder", () => {
  it("production policy: nonce + strict-dynamic, no unsafe-inline/eval for scripts or style elements", () => {
    const csp = buildCsp("abc", { dev: false, supabaseUrl: "https://x.supabase.co", appUrl: "https://app.example" });
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).toContain("style-src 'self' https://fonts.googleapis.com 'nonce-abc'");
    expect(csp).not.toMatch(/'unsafe-eval'/);
    expect(csp).toContain("connect-src 'self' https://x.supabase.co");
    expect(csp).toContain("upgrade-insecure-requests");
  });
  it("development and plain-http localhost keep working", () => {
    const csp = buildCsp("abc", { dev: true, supabaseUrl: "http://127.0.0.1:55321", appUrl: "http://localhost:3000" });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("ws:");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });
});

describe("toPublicSupabaseUrl", () => {
  afterEach(() => {
    delete process.env.SUPABASE_INTERNAL_URL;
  });
  it("rewrites internal-origin URLs to the public origin, leaves others alone", async () => {
    const { toPublicSupabaseUrl } = await import("@/lib/env");
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:55321";
    expect(toPublicSupabaseUrl("http://host.docker.internal:55321/storage/v1/object/sign/x?token=t")).toBe(
      "http://host.docker.internal:55321/storage/v1/object/sign/x?token=t",
    );
    process.env.SUPABASE_INTERNAL_URL = "http://host.docker.internal:55321";
    expect(toPublicSupabaseUrl("http://host.docker.internal:55321/storage/v1/object/sign/x?token=t")).toBe(
      "http://127.0.0.1:55321/storage/v1/object/sign/x?token=t",
    );
    expect(toPublicSupabaseUrl("https://elsewhere.example/a")).toBe("https://elsewhere.example/a");
  });
});
