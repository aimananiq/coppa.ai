#!/usr/bin/env node
/**
 * `pnpm setup:local` — one-command local environment.
 *  1. Checks Docker is reachable.
 *  2. Starts local Supabase (ports 553xx) if it is not running.
 *  3. Writes/updates .env.local with the local Supabase URL and keys,
 *     preserving any values you already set (e.g. ANTHROPIC_API_KEY).
 *  4. Starts Redis via docker compose.
 * Safe to run repeatedly. Never touches remote projects.
 */
import { execSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const run = (cmd, opts = {}) => execSync(cmd, { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", ...opts });
const step = (msg) => console.log(`\n▸ ${msg}`);

step("Checking Docker");
if (spawnSync("docker", ["info"], { stdio: "ignore" }).status !== 0) {
  console.error("✗ Docker is not running. Start Docker Desktop or `colima start`, then re-run.");
  process.exit(1);
}
console.log("✓ Docker is running");

step("Starting local Supabase (this can take a few minutes the first time)");
let status = "";
try {
  status = run("supabase status -o env");
} catch {
  spawnSync("supabase", ["start"], { stdio: "inherit" });
  status = run("supabase status -o env");
}
const env = Object.fromEntries(
  status
    .split("\n")
    .map((l) => /^([A-Z_]+)="?([^"]*)"?$/.exec(l.trim()))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
if (!env.API_URL || !env.PUBLISHABLE_KEY || !env.SECRET_KEY) {
  console.error("✗ Could not read Supabase status. Run `supabase status` to investigate.");
  process.exit(1);
}
console.log(`✓ Supabase API at ${env.API_URL} · Studio at ${env.STUDIO_URL ?? "http://127.0.0.1:55323"}`);

step("Writing .env.local");
const wanted = {
  NEXT_PUBLIC_SUPABASE_URL: env.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: env.SECRET_KEY,
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  REDIS_URL: "redis://localhost:6379",
  // Local Supabase's Mailpit: every email lands in the inbox at http://127.0.0.1:55324
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "55325",
  MAIL_FROM: "Coursefile.ai <no-reply@coppa.local>",
};
const lines = existsSync(".env.local") ? readFileSync(".env.local", "utf8").split("\n") : ["# Local development — managed by `pnpm setup:local`. Not committed."];
for (const [key, value] of Object.entries(wanted)) {
  const i = lines.findIndex((l) => l.startsWith(`${key}=`));
  if (i >= 0) {
    // Supabase keys/URL always follow the local stack; other values you set are preserved.
    if (key.startsWith("NEXT_PUBLIC_SUPABASE") || key === "SUPABASE_SECRET_KEY") lines[i] = `${key}=${value}`;
  } else {
    lines.push(`${key}=${value}`);
  }
}
// Encrypts institution API keys at rest. Generated once and NEVER replaced (that would orphan saved keys).
if (!lines.some((l) => /^COPPA_ENCRYPTION_KEY=.+/.test(l))) lines.push(`COPPA_ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`);
if (!lines.some((l) => /^#?\s*ANTHROPIC_API_KEY=/.test(l))) lines.push("# ANTHROPIC_API_KEY=   # add your key to enable live agent replies");
writeFileSync(".env.local", lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n").trimEnd() + "\n", { mode: 0o600 });
chmodSync(".env.local", 0o600); // holds the service-role key: owner-only, even if the file already existed
console.log("✓ .env.local is ready" + (lines.some((l) => /^ANTHROPIC_API_KEY=.+/.test(l)) ? " (AI key present)" : " (no AI key — agents will say they are not configured)"));

step("Starting Redis");
const compose = spawnSync("docker", ["compose", "version"], { stdio: "ignore" }).status === 0 ? ["docker", ["compose"]] : ["docker-compose", []];
const redis = spawnSync(compose[0], [...compose[1], "up", "-d", "redis"], { stdio: "inherit" });
if (redis.status !== 0) {
  console.error("✗ Could not start Redis. Background exports and knowledge processing need it.");
  process.exit(1);
}
console.log("✓ Redis on localhost:6379");

console.log(`
Done. Next:
  pnpm db:seed     # optional: demo institution, users and data
  pnpm dev:all     # app on http://localhost:3000 + background worker
`);
