import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/**
 * OAuth / PKCE callback.
 *
 * MUST use NEXT_PUBLIC_SUPABASE_URL (the proxy URL) — not SUPABASE_INTERNAL_URL.
 * The PKCE verifier cookie is keyed by the Supabase URL the browser used.
 * If the server uses a different URL, it can't find the verifier.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  let next = searchParams.get("next") ?? "/workspace";

  if (!next.startsWith("/")) {
    next = "/workspace";
  }

  if (code) {
    const cookieStore = await cookies();
    // Use SUPABASE_INTERNAL_URL for the actual API call (server can reach Kong directly)
    // BUT override storageKey to match the browser client's cookie name.
    // Browser uses NEXT_PUBLIC_SUPABASE_URL hostname ("coursefile") → "sb-coursefile-auth-token"
    // Server uses SUPABASE_INTERNAL_URL hostname ("supabasekong-...") → different key
    // The PKCE verifier cookie is stored under the browser's key — server must use the same.
    const publicUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "https://coursefile.ai");
    const browserStorageKey = `sb-${publicUrl.hostname.split(".")[0]}-auth-token`;

    const supabase = createServerClient(
      process.env.SUPABASE_INTERNAL_URL || process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        auth: { storageKey: browserStorageKey },
        cookies: {
          getAll() { return cookieStore.getAll(); },
          setAll(cookiesToSet) {
            try { for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options); }
            catch { /* read-only context */ }
          },
        },
      },
    );
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      const forwardedHost = request.headers.get("x-forwarded-host");
      const isLocalEnv = process.env.NODE_ENV === "development";

      if (isLocalEnv) {
        return NextResponse.redirect(`${origin}${next}`);
      } else if (forwardedHost) {
        return NextResponse.redirect(`https://${forwardedHost}${next}`);
      } else {
        return NextResponse.redirect(`${origin}${next}`);
      }
    }
    console.error("Auth callback exchange error:", error.message);
  }

  // Redirect using forwarded host to avoid 0.0.0.0
  const forwardedHost = request.headers.get("x-forwarded-host");
  const base = forwardedHost ? `https://${forwardedHost}` : (process.env.NEXT_PUBLIC_APP_URL || origin);
  return NextResponse.redirect(`${base}/login?error=auth_callback`);
}
