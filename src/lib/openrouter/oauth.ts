import "server-only";
import crypto from "node:crypto";

export interface PKCEPair {
  verifier: string;
  challenge: string;
}

export function generatePKCE(): PKCEPair {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function getAuthUrl(challenge: string, callbackUrl: string): string {
  const params = new URLSearchParams({
    callback_url: callbackUrl,
    code_challenge: challenge,
    code_challenge_method: "S256",
    key_label: "coursefile.ai",
  });
  return `https://openrouter.ai/auth?${params.toString()}`;
}

export async function exchangeCode(code: string, verifier: string): Promise<string> {
  const res = await fetch("https://openrouter.ai/api/v1/auth/keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`OpenRouter key exchange failed (${res.status}): ${body.slice(0, 200)}`);
  }
  const data = (await res.json()) as { key: string };
  if (!data.key || !data.key.startsWith("sk-or-")) {
    throw new Error("OpenRouter returned an unexpected response (missing key)");
  }
  return data.key;
}
