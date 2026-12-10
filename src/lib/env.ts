import { z } from "zod";

/**
 * Environment configuration, validated with Zod.
 * Never hardcode secrets — every credential is read from the environment.
 * Server-only values must never be imported into client components.
 */

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
});

const serverSchema = publicSchema.extend({
  SUPABASE_SECRET_KEY: z.string().min(20).optional(),
  ANTHROPIC_API_KEY: z.string().min(10).optional(),
  COPPA_AI_MODEL: z.string().min(3).default("claude-opus-5-5"),
  COPPA_AI_EFFORT: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
  REDIS_URL: z.url().default("redis://localhost:6379"),
  /** 32 random bytes, base64 — encrypts institution API keys at rest. */
  COURSEFILE_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64-encoded")
    .optional(),
  // WhatsApp / WAHA (all optional — WhatsApp features disabled when unset)
  WAHA_API_URL: z.url().optional(),
  WAHA_API_KEY: z.string().min(1).optional(),
  WAHA_SESSION: z.string().min(1).optional(),
  WHATSAPP_WEBHOOK_SECRET: z.string().min(1).optional(),
  WHATSAPP_POLL_TOKEN: z.string().min(1).optional(),
  WHATSAPP_DEFAULT_INSTITUTION_ID: z.uuid().optional(),
  // Google OAuth + Drive (all optional — Google Drive features disabled when unset)
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  GOOGLE_REDIRECT_URI: z.url().optional(),
  // Platform AI provider for the ANTHROPIC_API_KEY env var (default: auto-detect from key/URL).
  // Set to "ariaseta", "openrouter", etc. when ANTHROPIC_API_KEY is not an Anthropic key.
  PLATFORM_AI_PROVIDER: z.string().optional(),
  // Sentry (optional — error monitoring disabled when unset)
  SENTRY_DSN: z.url().optional(),
  // HitPay payment gateway (optional — upgrade buttons hidden when unset)
  HITPAY_API_KEY: z.string().min(1).optional(),
  HITPAY_SALT: z.string().min(1).optional(),
  HITPAY_SANDBOX: z.string().optional(),
  // Resend (email receipts — optional)
  RESEND_API_KEY: z.string().min(1).optional(),
});

export type PublicEnv = z.infer<typeof publicSchema>;
export type ServerEnv = z.infer<typeof serverSchema>;

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

function format(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
}

export function parsePublicEnv(source: Record<string, string | undefined>): PublicEnv {
  const result = publicSchema.safeParse(source);
  if (!result.success) {
    throw new ConfigurationError(`Invalid public environment: ${format(result.error)}`);
  }
  return result.data;
}

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverSchema.safeParse(source);
  if (!result.success) {
    throw new ConfigurationError(`Invalid server environment: ${format(result.error)}`);
  }
  return result.data;
}

/** Public env. NEXT_PUBLIC_* must be referenced literally so Next.js can inline them. */
export function publicEnv(): PublicEnv {
  return parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  });
}

export function serverEnv(): ServerEnv {
  return parseServerEnv(process.env);
}

/**
 * Supabase URL for SERVER-SIDE calls. Defaults to the public URL; set SUPABASE_INTERNAL_URL when the server
 * reaches Supabase on a different address (private network, or a container reaching the host).
 * All server clients must use this so session cookie names stay consistent.
 */
export function supabaseServerUrl(): string {
  return process.env.SUPABASE_INTERNAL_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
}

/** Rewrite a URL produced server-side (e.g. a signed Storage URL) so browsers can reach it. */
export function toPublicSupabaseUrl(url: string): string {
  const internal = process.env.SUPABASE_INTERNAL_URL;
  const pub = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!internal || !pub || internal === pub) return url;
  const u = new URL(url);
  const i = new URL(internal);
  if (u.origin !== i.origin) return url;
  const p = new URL(pub);
  return new URL(u.pathname + u.search, p.origin).toString();
}

/** True when Supabase public config is present (used to show a setup notice instead of failing). */
export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}
