"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Client-side OAuth callback page.
 *
 * GoTrue server-side OAuth redirects here with tokens in the URL hash:
 *   /auth/callback#access_token=XXX&refresh_token=XXX&...
 *
 * The Supabase JS client auto-detects hash tokens on createClient(),
 * but we need to explicitly call setSession for server-side OAuth flows.
 */
export default function AuthCallbackPage() {
  const router = useRouter();
  const [status, setStatus] = useState("Signing you in...");
  const [debug, setDebug] = useState("");

  useEffect(() => {
    const handleCallback = async () => {
      // Debug: log what we received
      const fullUrl = window.location.href;
      const hash = window.location.hash.substring(1); // remove #
      const search = window.location.search;
      setDebug(`URL: ${fullUrl}\nHash: ${hash ? hash.substring(0, 100) : "(empty)"}\nSearch: ${search || "(empty)"}`);

      const params = new URLSearchParams(hash);

      const accessToken = params.get("access_token");
      const refreshToken = params.get("refresh_token");

      // Check for errors in hash
      const error = params.get("error");
      if (error) {
        const desc = params.get("error_description") || error;
        setStatus(`Error: ${desc}`);
        setTimeout(() => router.replace("/login?error=auth_callback"), 2000);
        return;
      }

      if (!accessToken || !refreshToken) {
        // No tokens in hash — might be a code-based flow or direct navigation
        // Try checking if session already exists
        const { createClient } = await import("@/lib/supabase/client");
        const supabase = createClient();
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          router.replace("/workspace");
          return;
        }
        setStatus("No authentication tokens found.");
        setTimeout(() => router.replace("/login?error=auth_callback"), 2000);
        return;
      }

      // Set the session explicitly using the tokens from the hash
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

      if (sessionError) {
        setStatus(`Session error: ${sessionError.message}`);
        setTimeout(() => router.replace("/login?error=auth_callback"), 2000);
        return;
      }

      // Clear the hash from URL for security
      window.history.replaceState(null, "", window.location.pathname);
      router.replace("/workspace");
    };

    handleCallback();
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center">
      <p className="text-muted-foreground">{status}</p>
      {debug && <pre className="mt-4 text-xs text-muted-foreground whitespace-pre-wrap max-w-lg">{debug}</pre>}
    </div>
  );
}
// rebuild 1796714304
