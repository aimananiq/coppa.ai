/**
 * `pnpm ai:reseal` — re-encrypt every stored institution API key with the CURRENT COPPA_ENCRYPTION_KEY.
 * Rotation: put the new key in COPPA_ENCRYPTION_KEY, the old one in COPPA_ENCRYPTION_KEY_PREVIOUS, run this,
 * then remove COPPA_ENCRYPTION_KEY_PREVIOUS. Prints counts only — never key material.
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { masterKeys, openAny, seal, secretAad } from "@/lib/ai/secret-box";

const url = process.env.SUPABASE_INTERNAL_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) {
  console.error("✗ NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are required");
  process.exit(1);
}
const db = createClient<Database>(url, secret, { auth: { persistSession: false } });
const keys = masterKeys();
const { data: rows, error } = await db.from("institution_ai_secrets").select("institution_id, provider, encrypted_key");
if (error) {
  console.error("✗ Could not read secrets:", error.message);
  process.exit(1);
}
let resealed = 0;
let failed = 0;
for (const row of rows ?? []) {
  try {
    const { plaintext } = openAny(row.encrypted_key, secretAad(row.institution_id, row.provider), keys);
    const { error: upErr } = await db
      .from("institution_ai_secrets")
      .update({ encrypted_key: seal(plaintext, secretAad(row.institution_id, row.provider), keys[0]!) })
      .eq("institution_id", row.institution_id)
      .eq("provider", row.provider);
    if (upErr) throw new Error(upErr.message);
    resealed += 1;
  } catch {
    failed += 1;
  }
}
console.log(`✓ Re-sealed ${resealed} key(s)${failed ? `, ✗ ${failed} could not be decrypted (owners must re-enter them)` : ""}.`);
