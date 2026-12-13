import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getActiveMembership } from "@/lib/auth/dal";
import { getAuthUrl, generateOAuthNonce, encodeOAuthState } from "@/lib/google/oauth";

export const dynamic = "force-dynamic";

/** GET /api/google/connect — sets CSRF cookie then redirects to Google OAuth. */
export async function GET() {
  const membership = await getActiveMembership();
  if (!membership) {
    redirect("/login");
  }

  const nonce = generateOAuthNonce();
  const state = encodeOAuthState(membership.institutionId, nonce);

  const jar = await cookies();
  jar.set("google_oauth_state", nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/api/google/callback",
  });

  redirect(getAuthUrl(state));
}
