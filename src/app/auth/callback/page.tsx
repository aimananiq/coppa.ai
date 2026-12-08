"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Client-side OAuth callback page.
 *
 * GoTrue server-side OAuth passes tokens in the URL hash fragment (#access_token=...).
 * Hash fragments never reach the server, so we need a client page to detect them.
 * The Supabase JS client automatically picks up tokens from the hash on page load.
 */
export default function AuthCallbackPage() {
  const router = useRouter();

  useEffect(() => {
    const handleCallback = async () => {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();

      // Check if there's an error in the hash
      const hash = window.location.hash;
      if (hash.includes("error=")) {
        router.replace("/login?error=auth_callback");
        return;
      }

      // The Supabase client automatically detects tokens in the URL hash
      // and sets up the session. We just need to wait for it.
      const { data: { session } } = await supabase.auth.getSession();

      if (session) {
        router.replace("/workspace");
      } else {
        // Give it a moment — the client may still be processing the hash
        await new Promise((r) => setTimeout(r, 1000));
        const { data: { session: retrySession } } = await supabase.auth.getSession();
        if (retrySession) {
          router.replace("/workspace");
        } else {
          router.replace("/login?error=auth_callback");
        }
      }
    };

    handleCallback();
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center">
      <p className="text-muted-foreground">Signing you in...</p>
    </div>
  );
}
