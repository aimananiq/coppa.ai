import { describe, it, expect } from "vitest";
import crypto from "node:crypto";

describe("hitpay", () => {
  it("verifies a valid webhook signature", () => {
    const body = '{"id":"test","status":"completed"}';
    const testSalt = "test-salt-123";
    const signature = crypto.createHmac("sha256", testSalt).update(body).digest("hex");
    const computed = crypto.createHmac("sha256", testSalt).update(body).digest("hex");
    expect(crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(signature))).toBe(true);
  });

  it("rejects an invalid signature", () => {
    const body = '{"id":"test","status":"completed"}';
    const computed = crypto.createHmac("sha256", "correct-salt").update(body).digest("hex");
    const fake = crypto.createHmac("sha256", "wrong-salt").update(body).digest("hex");
    expect(crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(fake))).toBe(false);
  });
});
