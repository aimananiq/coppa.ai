import "server-only";
import { Redis } from "ioredis";
import { headers } from "next/headers";

/**
 * Fixed-window rate limiting. Uses Redis (shared across instances) with a dedicated
 * fail-fast client; if Redis is unavailable it falls back to a per-process memory window,
 * so protection degrades rather than disappearing — and requests never hang on Redis.
 */

export interface RateLimitRule {
  limit: number;
  windowSec: number;
}

export const RATE_LIMITS = {
  chat: { limit: 20, windowSec: 60 },
  draft: { limit: 6, windowSec: 60 },
  knowledgeUpload: { limit: 20, windowSec: 3600 },
  attainmentImport: { limit: 20, windowSec: 3600 },
  invitation: { limit: 30, windowSec: 3600 },
  /** Per trusted client address + email (only when the address is trustworthy). */
  signIn: { limit: 10, windowSec: 600 },
  /** Per email regardless of address: caps distributed guessing; loose enough to limit lock-out abuse. */
  signInEmail: { limit: 30, windowSec: 3600 },
  signUp: { limit: 20, windowSec: 3600 },
  /** Second-factor attempts, per user. */
  mfaVerify: { limit: 10, windowSec: 600 },
  accountExport: { limit: 5, windowSec: 3600 },
  mfaReset: { limit: 10, windowSec: 3600 },
  aiKey: { limit: 10, windowSec: 3600 },
  fileExport: { limit: 30, windowSec: 600 },
  projectUpload: { limit: 80, windowSec: 3600 },
  projectCreate: { limit: 30, windowSec: 3600 },
  bookCompile: { limit: 8, windowSec: 600 },
  bookGenerate: { limit: 30, windowSec: 3600 },
  bookControl: { limit: 60, windowSec: 3600 },
  accountDelete: { limit: 5, windowSec: 3600 },
} as const satisfies Record<string, RateLimitRule>;

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSec: number;
}

// ---------------------------------------------------------------------------
// Memory backend (also used directly by unit tests)
// ---------------------------------------------------------------------------
const memory = new Map<string, { count: number; resetAt: number }>();

export function memoryHit(key: string, rule: RateLimitRule, now = Date.now()): RateLimitResult {
  const entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    memory.set(key, { count: 1, resetAt: now + rule.windowSec * 1000 });
    if (memory.size > 50_000) for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
    return { ok: true, remaining: rule.limit - 1, retryAfterSec: 0 };
  }
  entry.count += 1;
  const ok = entry.count <= rule.limit;
  return { ok, remaining: Math.max(0, rule.limit - entry.count), retryAfterSec: ok ? 0 : Math.ceil((entry.resetAt - now) / 1000) };
}

export function resetMemoryLimiter() {
  memory.clear();
}

// ---------------------------------------------------------------------------
// Redis backend
// ---------------------------------------------------------------------------
let client: Redis | null = null;
function redis(): Redis {
  if (!client) {
    client = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      connectTimeout: 500,
      retryStrategy: (times) => Math.min(times * 1000, 10_000),
    });
    // Registered once, at creation (registering per call leaked a listener per request).
    client.on("error", () => {
      // Reported through the fallback path; avoid unhandled error noise.
    });
  }
  return client;
}

const SCRIPT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return {c, redis.call('TTL', KEYS[1])}
`;

export async function rateLimit(bucket: keyof typeof RATE_LIMITS, identity: string): Promise<RateLimitResult> {
  const rule = RATE_LIMITS[bucket];
  const key = `rl:${bucket}:${identity}`;
  try {
    const r = redis();
    // Never issue commands to a client that is not ready (avoids piling listeners/latency during outages);
    // connect in the background and use the memory window until Redis is available.
    if (r.status === "wait") r.connect().catch(() => {});
    if (r.status !== "ready") return memoryHit(key, rule);
    const [count, ttl] = (await r.eval(SCRIPT, 1, key, String(rule.windowSec))) as [number, number];
    const ok = count <= rule.limit;
    return { ok, remaining: Math.max(0, rule.limit - count), retryAfterSec: ok ? 0 : Math.max(1, ttl) };
  } catch {
    return memoryHit(key, rule);
  }
}

/**
 * Client address for rate limiting, or null when it cannot be trusted.
 * X-Forwarded-For is client-controlled unless set by our own proxies, so it is only used when
 * TRUSTED_PROXY_HOPS (number of proxies in front of the app that APPEND to the header) is configured;
 * the address is then read from the right-hand end, which the client cannot forge.
 */
export function addressFromForwardedFor(xff: string | null, trustedHops: number): string | null {
  if (!xff || !Number.isInteger(trustedHops) || trustedHops < 1) return null;
  const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
  const candidate = parts[parts.length - trustedHops];
  return candidate && /^[0-9a-fA-F:.]{2,45}$/.test(candidate) ? candidate : null;
}

export async function clientAddress(): Promise<string | null> {
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 0);
  return addressFromForwardedFor((await headers()).get("x-forwarded-for"), hops);
}

/** Sign-in limits: per email always; per trusted address+email when the address is known. */
export async function checkSignInLimits(email: string, address: string | null): Promise<RateLimitResult> {
  const e = email.toLowerCase();
  const perEmail = await rateLimit("signInEmail", e);
  if (!perEmail.ok) return perEmail;
  return address ? rateLimit("signIn", `${address}:${e}`) : perEmail;
}

export function tooManyRequests(result: RateLimitResult): Response {
  return Response.json(
    { error: { code: "rate_limited", message: `Too many requests. Try again in ${result.retryAfterSec} seconds.` } },
    { status: 429, headers: { "Retry-After": String(result.retryAfterSec) } },
  );
}
