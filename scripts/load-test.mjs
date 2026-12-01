#!/usr/bin/env node
/**
 * `pnpm load:test [--url http://localhost:3000] [--duration 20] [--concurrency 20] [--paths /,/login,/api/health]`
 * Dependency-free HTTP load generator: closed-loop workers, reports throughput and latency percentiles.
 * Only run against environments you own. Not a substitute for a production load test.
 */
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const base = args.url ?? "http://localhost:3000";
const duration = Number(args.duration ?? 20) * 1000;
const concurrency = Number(args.concurrency ?? 20);
const paths = (args.paths ?? "/,/login,/api/health").split(",");
const cookie = args.cookie;

if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base) && !args["i-own-this-host"]) {
  console.error("Refusing to load-test a non-local URL without --i-own-this-host yes");
  process.exit(1);
}

const results = new Map(paths.map((p) => [p, { lat: [], errors: 0, statuses: {} }]));
const end = Date.now() + duration;

async function worker(id) {
  let i = id;
  while (Date.now() < end) {
    const path = paths[i++ % paths.length];
    const r = results.get(path);
    const t = performance.now();
    try {
      const res = await fetch(base + path, { redirect: "manual", headers: cookie ? { cookie } : {} });
      await res.arrayBuffer();
      r.lat.push(performance.now() - t);
      r.statuses[res.status] = (r.statuses[res.status] ?? 0) + 1;
      if (res.status >= 500) r.errors += 1;
    } catch {
      r.errors += 1;
    }
  }
}

const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : NaN);
console.log(`Load test: ${base} · ${concurrency} concurrent · ${duration / 1000}s · ${paths.join(", ")}`);
const started = performance.now();
await Promise.all(Array.from({ length: concurrency }, (_, i) => worker(i)));
const secs = (performance.now() - started) / 1000;
let total = 0;
console.log("path".padEnd(16), "req".padStart(7), "rps".padStart(7), "p50ms".padStart(7), "p95ms".padStart(7), "p99ms".padStart(7), "5xx/err".padStart(8), " statuses");
for (const [path, r] of results) {
  const s = [...r.lat].sort((a, b) => a - b);
  total += s.length;
  console.log(
    path.padEnd(16),
    String(s.length).padStart(7),
    (s.length / secs).toFixed(1).padStart(7),
    pct(s, 50).toFixed(0).padStart(7),
    pct(s, 95).toFixed(0).padStart(7),
    pct(s, 99).toFixed(0).padStart(7),
    String(r.errors).padStart(8),
    " " + JSON.stringify(r.statuses),
  );
}
console.log(`Total ${total} requests, ${(total / secs).toFixed(1)} req/s`);
