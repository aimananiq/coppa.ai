import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { safeRedirectPath } from "@/lib/http/safe-redirect";

/**
 * Server-side OAuth / PKCE callback.
 *
 * Uses the PUBLIC Supabase URL (not internal) to match the PKCE verifier
 * that the browser-side SDK stored. The server proxies requests anyway,
 * so using the public URL still works.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || url.origin;
  const code = url.searchParams.get("code");
  const next = safeRedirectPath(url.searchParams.get("next"));

  if (code) {
    const cookieStore = await cookies();
    // Use the PUBLIC URL (same as browser client) so PKCE verifier matches
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";

    const supabase = createServerClient(supabaseUrl, supabaseKey, {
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
            // Called from route handler — cookies may be read-only in some contexts
          }
        },
      },
    });

    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, appUrl));
    }
    console.error("Auth callback error:", error.message);
  }

  return NextResponse.redirect(new URL("/login?error=auth_callback", appUrl));
}
