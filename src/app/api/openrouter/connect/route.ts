import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getActiveMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { generatePKCE, getAuthUrl } from "@/lib/openrouter/oauth";
import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const COOKIE_NAME = "or_pkce_verifier";
const COOKIE_MAX_AGE = 10 * 60; // 10 minutes

/** GET /api/openrouter/connect — generates PKCE pair, stores verifier in a cookie, redirects to OpenRouter */
export async function GET() {
  const membership = await getActiveMembership();
  if (!membership || !can(membership.role, "institution.manage")) {
    redirect("/workspace/settings/ai?error=forbidden");
  }

  const { verifier, challenge } = generatePKCE();

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, verifier, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: COOKIE_MAX_AGE,
    path: "/",
  });

  const appUrl = publicEnv().NEXT_PUBLIC_APP_URL;
  const callbackUrl = `${appUrl}/api/openrouter/callback`;
  const authUrl = getAuthUrl(challenge, callbackUrl);

  redirect(authUrl);
}
