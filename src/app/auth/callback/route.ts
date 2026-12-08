import { NextResponse } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

/**
 * OAuth / PKCE callback.
 *
 * Key requirements:
 * 1. storageKey must match browser client's cookie name (sb-coursefile-auth-token)
 * 2. Session cookies must be set on the REDIRECT RESPONSE (not via cookies() API)
 * 3. Use SUPABASE_INTERNAL_URL for the API call but browserStorageKey for cookie matching
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  let next = searchParams.get("next") ?? "/workspace";

  if (!next.startsWith("/")) {
    next = "/workspace";
  }

  const forwardedHost = request.headers.get("x-forwarded-host");
  const appUrl = forwardedHost
    ? `https://${forwardedHost}`
    : (process.env.NEXT_PUBLIC_APP_URL || "https://coursefile.ai");

  if (code) {
    // Build the redirect response FIRST — cookies will be set on it
    const redirectUrl = `${appUrl}${next}`;
    const response = NextResponse.redirect(redirectUrl);

    // Browser storageKey: derived from NEXT_PUBLIC_SUPABASE_URL hostname
    const publicUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "https://coursefile.ai");
    const browserStorageKey = `sb-${publicUrl.hostname.split(".")[0]}-auth-token`;

    const supabase = createServerClient(
      process.env.SUPABASE_INTERNAL_URL || process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        auth: { storageKey: browserStorageKey },
        cookies: {
          getAll() {
            return request.headers.get("cookie")?.split("; ").map((c) => {
              const [name, ...rest] = c.split("=");
              return { name: name!, value: rest.join("=") };
            }) ?? [];
          },
          setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
            // Set cookies on the RESPONSE — this is critical
            for (const { name, value, options } of cookiesToSet) {
              response.cookies.set(name, value, options);
            }
          },
        },
      },
    );

    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return response; // Redirect with session cookies set
    }
    console.error("Auth callback exchange error:", error.message);
  }

  return NextResponse.redirect(`${appUrl}/login?error=auth_callback`);
}
