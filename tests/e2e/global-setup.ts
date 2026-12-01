import { Redis } from "ioredis";

/** Clear rate-limit counters so repeated local runs start fresh (never touches other keys). */
export default async function globalSetup() {
  const url = process.env.REDIS_URL ?? "redis://localhost:6379";
  if (!/^redis:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/\d+)?$/.test(url)) {
    console.warn(`[e2e] Not clearing rate-limit keys: REDIS_URL is not local (${url.replace(/\/\/.*@/, "//***@")}).`);
    return;
  }
  const redis = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1, connectTimeout: 1000 });
  try {
    await redis.connect();
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(cursor, "MATCH", "rl:*", "COUNT", 500);
      cursor = next;
      if (keys.length) await redis.del(...keys);
    } while (cursor !== "0");
  } catch {
    // Redis not running: the app falls back to in-memory limits, which reset with the server.
  } finally {
    redis.disconnect();
  }
}
