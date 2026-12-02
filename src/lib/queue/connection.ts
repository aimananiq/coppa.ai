import { Redis } from "ioredis";

let shared: Redis | null = null;

/** Shared Redis connection for BullMQ (maxRetriesPerRequest must be null for workers). */
export function getRedis(url = process.env.REDIS_URL ?? "redis://localhost:6379"): Redis {
  if (!shared) {
    shared = new Redis(url, { maxRetriesPerRequest: null, lazyConnect: true });
  }
  return shared;
}

/** BullMQ key prefix. End-to-end tests use their own prefix so they never share jobs with a developer's running worker. */
export function queuePrefix(): string {
  return process.env.QUEUE_PREFIX?.trim() || "bull";
}
