import { createHash, randomBytes } from "node:crypto";

/** 256-bit URL-safe secret. Only its hash is stored. */
export function generateInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Must match `encode(extensions.digest(token, 'sha256'), 'hex')` in accept_invitation(). */
export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
