import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM envelope for institution API keys.
 * Format: v1.<iv b64url (12 B)>.<ciphertext b64url>.<tag b64url (16 B)>; AAD binds the ciphertext to its
 * institution, so a ciphertext copied to another institution's row will not decrypt.
 * Rotation: set the new key in COURSEFILE_ENCRYPTION_KEY and the old one in COURSEFILE_ENCRYPTION_KEY_PREVIOUS;
 * `open` accepts either, and `pnpm ai:reseal` re-encrypts everything with the current key.
 */
export class SecretBoxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecretBoxError";
  }
}

const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Additional authenticated data: binds a ciphertext to its institution and provider (legacy Anthropic rows: institution only). */
export function secretAad(institutionId: string, provider: string): string {
  return provider === "anthropic" ? institutionId : `${institutionId}:${provider}`;
}

export function parseMasterKey(value: string | undefined): Buffer {
  if (!value) throw new SecretBoxError("COURSEFILE_ENCRYPTION_KEY is not set");
  const key = Buffer.from(value, "base64");
  if (key.length !== 32) throw new SecretBoxError("COURSEFILE_ENCRYPTION_KEY must be 32 bytes, base64-encoded");
  return key;
}

/** Current key first, then the previous one (rotation window). */
export function masterKeys(env: { current?: string; previous?: string } = { current: process.env.COURSEFILE_ENCRYPTION_KEY, previous: process.env.COURSEFILE_ENCRYPTION_KEY_PREVIOUS }): Buffer[] {
  const keys = [parseMasterKey(env.current)];
  if (env.previous) keys.push(parseMasterKey(env.previous));
  return keys;
}

export function seal(plaintext: string, aad: string, masterKey: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", masterKey, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), ct.toString("base64url"), cipher.getAuthTag().toString("base64url")].join(".");
}

function openWith(sealed: string, aad: string, masterKey: Buffer): string {
  const [version, ivB64, ctB64, tagB64] = sealed.split(".");
  if (version !== "v1" || !ivB64 || !ctB64 || !tagB64) throw new SecretBoxError("Unsupported secret format");
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new SecretBoxError("Malformed secret");
  const decipher = createDecipheriv("aes-256-gcm", masterKey, iv, { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(ctB64, "base64url")), decipher.final()]).toString("utf8");
}

/** Decrypt with any of the given keys; reports whether a re-seal with the current key is advisable. */
export function openAny(sealed: string, aad: string, keys: Buffer[]): { plaintext: string; usedPrevious: boolean } {
  for (const [i, key] of keys.entries()) {
    try {
      return { plaintext: openWith(sealed, aad, key), usedPrevious: i > 0 };
    } catch (err) {
      if (err instanceof SecretBoxError && err.message !== "Secret could not be decrypted") throw err;
    }
  }
  throw new SecretBoxError("Secret could not be decrypted (wrong key or tampered data)");
}

export function open(sealed: string, aad: string, masterKey: Buffer): string {
  try {
    return openWith(sealed, aad, masterKey);
  } catch (err) {
    if (err instanceof SecretBoxError) throw err;
    throw new SecretBoxError("Secret could not be decrypted (wrong key or tampered data)");
  }
}
