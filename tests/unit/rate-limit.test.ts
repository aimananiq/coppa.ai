import { beforeEach, describe, expect, it } from "vitest";
import { memoryHit, RATE_LIMITS, resetMemoryLimiter } from "@/lib/rate-limit";

describe("memory rate limiter", () => {
  beforeEach(() => resetMemoryLimiter());

  it("allows up to the limit then blocks with a retry-after", () => {
    const rule = { limit: 3, windowSec: 60 };
    const now = 1_000_000;
    expect([1, 2, 3].map(() => memoryHit("k", rule, now).ok)).toEqual([true, true, true]);
    const blocked = memoryHit("k", rule, now + 10_000);
    expect(blocked).toEqual({ ok: false, remaining: 0, retryAfterSec: 50 });
  });

  it("resets after the window and isolates keys", () => {
    const rule = { limit: 1, windowSec: 10 };
    expect(memoryHit("a", rule, 0).ok).toBe(true);
    expect(memoryHit("a", rule, 1000).ok).toBe(false);
    expect(memoryHit("b", rule, 1000).ok).toBe(true);
    expect(memoryHit("a", rule, 10_001).ok).toBe(true);
  });

  it("has sensible configured limits", () => {
    expect(RATE_LIMITS.signIn.limit).toBeLessThanOrEqual(10);
    expect(RATE_LIMITS.chat.windowSec).toBe(60);
  });
});

describe("addressFromForwardedFor (P5-M1)", async () => {
  const { addressFromForwardedFor } = await import("@/lib/rate-limit");
  it("ignores X-Forwarded-For unless trusted proxy hops are configured", () => {
    expect(addressFromForwardedFor("1.2.3.4", 0)).toBeNull();
    expect(addressFromForwardedFor(null, 1)).toBeNull();
  });
  it("reads from the right-hand (proxy-appended) end so clients cannot spoof it", () => {
    // client claims 6.6.6.6; one trusted proxy appended the real peer 203.0.113.9
    expect(addressFromForwardedFor("6.6.6.6, 203.0.113.9", 1)).toBe("203.0.113.9");
    expect(addressFromForwardedFor("6.6.6.6, 198.51.100.7, 10.0.0.2", 2)).toBe("198.51.100.7");
    expect(addressFromForwardedFor("10.0.0.2", 2)).toBeNull();
    expect(addressFromForwardedFor("not-an-ip<script>", 1)).toBeNull();
  });
});

describe("checkSignInLimits", () => {
  it("blocks after the per-email limit even when addresses rotate", async () => {
    const { checkSignInLimits, RATE_LIMITS } = await import("@/lib/rate-limit");
    const email = `unit-${Date.now()}-${Math.random()}@example.test`;
    let last = { ok: true };
    for (let i = 0; i <= RATE_LIMITS.signInEmail.limit; i += 1) last = await checkSignInLimits(email, `10.0.0.${i % 250}`);
    expect(last.ok).toBe(false);
  });

  it("applies the tighter per-address limit when the address is trusted", async () => {
    const { checkSignInLimits, RATE_LIMITS } = await import("@/lib/rate-limit");
    const email = `unit-${Date.now()}-${Math.random()}@example.test`;
    const results = [];
    for (let i = 0; i <= RATE_LIMITS.signIn.limit; i += 1) results.push((await checkSignInLimits(email, "203.0.113.9")).ok);
    expect(results.at(-1)).toBe(false);
    expect(results.slice(0, RATE_LIMITS.signIn.limit).every(Boolean)).toBe(true);
  });
});

describe("rate limiter client hygiene", () => {
  it("does not add an event listener per call (regression: listener leak)", async () => {
    const { rateLimit } = await import("@/lib/rate-limit");
    const warnings: string[] = [];
    const onWarning = (w: Error) => warnings.push(w.name);
    process.on("warning", onWarning);
    for (let i = 0; i < 50; i += 1) await rateLimit("chat", `leak-check-${Math.random()}`);
    await new Promise((r) => setTimeout(r, 10));
    process.off("warning", onWarning);
    expect(warnings).not.toContain("MaxListenersExceededWarning");
  });
});
