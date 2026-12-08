import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { publicEnv, serverEnv, supabaseServerUrl, ConfigurationError } from "@/lib/env";
import type { Database } from "./database.types";

/** Request-scoped Supabase client acting as the signed-in user (RLS enforced). */
export async function createClient() {
  const env = publicEnv();
  const cookieStore = await cookies();
  // Override storageKey to match browser client cookie name
  const pubUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const storageKey = pubUrl ? `sb-${new URL(pubUrl).hostname.split(".")[0]}-auth-token` : undefined;

  return createServerClient<Database>(supabaseServerUrl(), env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    ...(storageKey ? { auth: { storageKey } } : {}),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component: cookies are read-only there.
          // The proxy refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

/**
 * Privileged client that BYPASSES RLS. Only for trusted server-side jobs
 * (workers, system seeding). Never use with user-supplied tenant ids without
 * an explicit membership check first.
 */
export function createServiceClient() {
  const env = serverEnv();
  if (!env.SUPABASE_SECRET_KEY) {
    throw new ConfigurationError("SUPABASE_SECRET_KEY is not set");
  }
  return createSupabaseClient<Database>(supabaseServerUrl(), env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
