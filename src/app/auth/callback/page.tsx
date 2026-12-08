"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";

/**
 * Client-side OAuth callback page.
 *
 * GoTrue v2.197+ uses PKCE flow: tokens come as ?code= in query string.
 * Older flows may use #access_token in hash fragment.
 * This page handles BOTH.
 */
function CallbackHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState("Signing you in...");

  useEffect(() => {
    const handleCallback = async () => {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();

      // Method 1: PKCE flow — code in query string (?code=XXX)
      const code = searchParams.get("code");
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!error) {
          router.replace("/workspace");
          return;
        }
        setStatus(`Session error: ${error.message}`);
        setTimeout(() => router.replace("/login?error=auth_callback"), 3000);
        return;
      }

      // Method 2: Implicit flow — tokens in hash (#access_token=XXX)
      const hash = window.location.hash.substring(1);
      if (hash) {
        const params = new URLSearchParams(hash);
        const error = params.get("error");
        if (error) {
          setStatus(`Error: ${params.get("error_description") || error}`);
          setTimeout(() => router.replace("/login?error=auth_callback"), 3000);
          return;
        }

        const accessToken = params.get("access_token");
        const refreshToken = params.get("refresh_token");
        if (accessToken && refreshToken) {
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (!sessionError) {
            window.history.replaceState(null, "", window.location.pathname);
            router.replace("/workspace");
            return;
          }
          setStatus(`Session error: ${sessionError.message}`);
          setTimeout(() => router.replace("/login?error=auth_callback"), 3000);
          return;
        }
      }

      // Method 3: Session might already exist (auto-detected by Supabase client)
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        router.replace("/workspace");
        return;
      }

      // Nothing worked
      setStatus("No authentication tokens received.");
      setTimeout(() => router.replace("/login"), 3000);
    };

    handleCallback();
  }, [router, searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center">
      <p className="text-muted-foreground">{status}</p>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><p className="text-muted-foreground">Loading...</p></div>}>
      <CallbackHandler />
    </Suspense>
  );
}
