import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeRedirectPath } from "@/lib/http/safe-redirect";
import { supabaseServerUrl } from "@/lib/env";

const PROTECTED_PREFIXES = ["/workspace"];
/** Reachable while a two-factor challenge is pending. */
const MFA_EXEMPT = ["/mfa", "/login", "/auth/", "/api/health"];
const AUTH_PAGES = ["/login", "/signup"];

/**
 * Refreshes the Supabase session cookie on every matched request and
 * gates protected routes. Authorisation (membership/role) is enforced again
 * in the data access layer and by RLS — this is only the first line.
 */
export async function updateSession(request: NextRequest, requestHeaders: Headers = new Headers(request.headers)) {
  const next = () => NextResponse.next({ request: { headers: requestHeaders } });
  let response = next();

  // Skip session refresh on auth callback — getUser() with the internal Supabase URL
  // can clear the PKCE verifier cookie that the callback handler needs.
  const path = request.nextUrl.pathname;
  if (path.startsWith("/auth/callback") || path.startsWith("/auth/confirm")) {
    return response;
  }

  const url = supabaseServerUrl() || undefined;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return response; // Not configured: pages render a setup notice.
  }

  // Override storageKey to match the browser client's cookie name.
  // Browser uses NEXT_PUBLIC_SUPABASE_URL hostname → "sb-coursefile-auth-token"
  // Server uses SUPABASE_INTERNAL_URL hostname → "sb-supabasekong-...-auth-token" (wrong)
  const publicUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const browserStorageKey = publicUrl
    ? `sb-${new URL(publicUrl).hostname.split(".")[0]}-auth-token`
    : undefined;

  const supabase = createServerClient(url, key, {
    ...(browserStorageKey ? { auth: { storageKey: browserStorageKey } } : {}),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        // Keep forwarded headers (e.g. CSP nonce) in sync with refreshed cookies.
        requestHeaders.set("cookie", request.cookies.toString());
        response = next();
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // Do not insert logic between client creation and getUser(); it refreshes the token.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && PROTECTED_PREFIXES.some((p) => path.startsWith(p))) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("next", path);
    return NextResponse.redirect(redirectUrl);
  }
  // Personal 2FA: a user with a verified factor must complete the challenge (aal2) before using the app.
  if (user && !MFA_EXEMPT.some((p) => path === p || path.startsWith(p))) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      if (path.startsWith("/api/")) {
        return NextResponse.json({ error: { code: "mfa_required", message: "Two-factor verification required." } }, { status: 401 });
      }
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/mfa";
      redirectUrl.search = "";
      if (path !== "/") redirectUrl.searchParams.set("next", path);
      return NextResponse.redirect(redirectUrl);
    }
  }

  if (user && AUTH_PAGES.includes(path)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = safeRedirectPath(request.nextUrl.searchParams.get("next"));
    redirectUrl.search = "";
    return NextResponse.redirect(redirectUrl);
  }
  return response;
}
