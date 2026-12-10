# WhatsApp Auto-Registration — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When an unregistered WhatsApp number messages coursefile.ai, auto-create a Free tier institution through a conversational onboarding with JARVIS, then let the user claim their workspace on the web via phone match or claim link.

**Architecture:** The webhook route looks up the inbound phone in `whatsapp_contacts` across all institutions. If not found, it auto-creates an institution + `tenant_config` (Free, `onboarding_complete=false`) + contact + claim token, then passes `isNewUser: true` to the handler. The handler routes into an onboarding conversation or the normal JARVIS flow based on the flag and `onboarding_complete`. A claim page at `/claim/[token]` lets a web user link accounts.

**Tech Stack:** Next.js 16 App Router, Supabase (service-role client in webhook), JARVIS LLM (via existing `getLlmProvider()`), `crypto.randomBytes` for tokens, existing `sendText`/`sendTypingIndicator` from `evolution.ts`.

**Spec:** `docs/superpowers/specs/2026-12-11-whatsapp-auto-registration-design.md`

---

## File Structure

### New files

```
supabase/migrations/
  20261211000000_whatsapp_auto_registration.sql   — onboarding_complete col + whatsapp_claim_tokens table + RLS

src/app/claim/[token]/
  page.tsx                                         — Claim page: validate token, join institution or prompt signup
```

### Modified files

```
src/lib/tenant/types.ts                            — Add onboardingComplete: boolean to TenantConfig
src/lib/tenant/config.ts                           — Add onboarding_complete to rowToConfig(); add to updateTenantConfig()
src/lib/env.ts                                     — WHATSAPP_DEFAULT_INSTITUTION_ID stays optional (already is); note removal from webhook guard
src/app/api/whatsapp/webhook/route.ts              — Replace static institutionId with phone lookup + auto-create; pass isNewUser
src/lib/whatsapp/handler.ts                        — Add isNewUser flag to input; add handleOnboarding(); returning user greeting
src/app/workspace/onboarding/page.tsx              — Trigger phone-match check after institution creation
```

---

## Task 1: Database migration

**File:** `supabase/migrations/20261211000000_whatsapp_auto_registration.sql`

### Steps

- [ ] Add `onboarding_complete` column to `tenant_config` (default `true` to avoid breaking existing rows)
- [ ] Create `whatsapp_claim_tokens` table with `id`, `institution_id`, `phone`, `token` (unique), `claimed_at` (nullable), `expires_at` (30 days), `created_at`
- [ ] Enable RLS on `whatsapp_claim_tokens`
- [ ] Add `claim_tokens_select` policy: authenticated users can SELECT tokens for their institution (membership check)
- [ ] Add `claim_tokens_public_read` policy: allow select by token value for unauthenticated claim validation (needed by the claim page server component which uses service-role anyway — keep policy permissive to `authenticated`)
- [ ] Create index on `whatsapp_claim_tokens(token)` for fast lookup
- [ ] Create index on `whatsapp_claim_tokens(phone)` for the phone-match flow

```sql
-- tenant_config: mark WhatsApp auto-created institutions as not fully onboarded.
ALTER TABLE public.tenant_config
  ADD COLUMN onboarding_complete boolean NOT NULL DEFAULT true;

-- whatsapp_claim_tokens: one-time links for web account linking.
CREATE TABLE public.whatsapp_claim_tokens (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid       NOT NULL REFERENCES public.institutions (id) ON DELETE CASCADE,
  phone         text        NOT NULL CHECK (phone ~ '^\d{7,15}$'),
  token         text        NOT NULL UNIQUE,
  claimed_at    timestamptz,
  expires_at    timestamptz NOT NULL DEFAULT now() + interval '30 days',
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_wct_token        ON public.whatsapp_claim_tokens (token);
CREATE INDEX idx_wct_phone        ON public.whatsapp_claim_tokens (phone);
CREATE INDEX idx_wct_institution  ON public.whatsapp_claim_tokens (institution_id);

ALTER TABLE public.whatsapp_claim_tokens ENABLE ROW LEVEL SECURITY;

-- Authenticated members can read their institution's tokens.
CREATE POLICY "claim_tokens_member_select" ON public.whatsapp_claim_tokens
  FOR SELECT TO authenticated
  USING (
    institution_id IN (
      SELECT institution_id FROM public.memberships WHERE user_id = auth.uid()
    )
  );
```

**After writing:** run `pnpm db:reset` (local only) then `pnpm db:types` to regenerate TypeScript types.

---

## Task 2: Update types and config

### 2a. `src/lib/tenant/types.ts`

- [ ] Add `onboardingComplete: boolean` field to the `TenantConfig` interface (after `tier`)

```typescript
export interface TenantConfig {
  // ... existing fields ...
  tier: Tier;
  onboardingComplete: boolean;   // false for WhatsApp auto-created institutions until JARVIS collects data
}
```

### 2b. `src/lib/tenant/config.ts`

- [ ] Add `onboarding_complete` mapping in `rowToConfig()`:

```typescript
onboardingComplete: (row["onboarding_complete"] as boolean) ?? true,
```

- [ ] Add mapping in `updateTenantConfig()`:

```typescript
if (updates.onboardingComplete !== undefined)
  dbUpdates["onboarding_complete"] = updates.onboardingComplete;
```

- [ ] Add `onboardingComplete: true` to the `insert` object in `createTenantConfig()` (default; callers that want `false` pass it via a new optional param or call `updateTenantConfig` immediately after)

> Note: The simplest approach is to add an optional `onboardingComplete?: boolean` param to `createTenantConfig(supabase, institutionId, tier, onboardingComplete = true)`.

### 2c. `src/lib/env.ts`

- [ ] `WHATSAPP_DEFAULT_INSTITUTION_ID` is already `z.uuid().optional()` — no schema change needed.
- [ ] Remove the hard guard in `webhook/route.ts` that returns 503 when it is absent (Task 3).
- [ ] Add a comment next to the env var noting it is now a legacy fallback and will be removed.

---

## Task 3: Webhook — phone lookup and auto-create

**File:** `src/app/api/whatsapp/webhook/route.ts`

### Key changes

- [ ] Remove the 503 guard that requires `WHATSAPP_DEFAULT_INSTITUTION_ID`
- [ ] After parsing `message`, call a new helper `resolveInstitution(supabase, message.phone, message.pushName)` that:
  1. Queries `whatsapp_contacts` by `phone` across all institutions (no institution filter — look globally): `SELECT wc.institution_id FROM whatsapp_contacts wc WHERE wc.phone = $phone LIMIT 1`
  2. If found → return `{ institutionId, isNewUser: false }`
  3. If not found → call `autoCreateInstitution(supabase, message.phone, message.pushName)` which:
     - Inserts into `institutions` with `name = "{pushName}'s Institution"` and a generated slug (`whatsapp-{randomHex6}`) and a system `created_by` (use a fixed sentinel UUID stored in env as `WHATSAPP_SYSTEM_USER_ID`, or if not set, skip the FK by using the service-role bypass — see note below)
     - Inserts into `tenant_config` with `tier='free'`, `onboarding_complete=false`
     - Inserts into `whatsapp_contacts` for this phone
     - Inserts into `whatsapp_claim_tokens` with `token = crypto.randomBytes(24).toString('base64url')`
     - Returns `{ institutionId, isNewUser: true, claimToken }`
- [ ] Pass `isNewUser` and `claimToken` through to `handleWhatsAppMessage` as new optional fields on `HandleMessageInput`
- [ ] Keep `env.WHATSAPP_DEFAULT_INSTITUTION_ID` as a fallback for legacy single-tenant deployments: if phone lookup fails and auto-create also fails, fall back to `WHATSAPP_DEFAULT_INSTITUTION_ID` with `isNewUser: false`

> **FK constraint on `institutions.created_by`:** The webhook uses service-role, which bypasses RLS, but FK constraints still apply. `institutions.created_by` references `auth.users(id)`. Options:
> - Add `WHATSAPP_SYSTEM_USER_ID` env var (a real service account user UUID). Preferred.
> - Or alter the migration to allow `created_by` to be null for system-created rows and handle it in the INSERT. Put this decision in `docs/DECISIONS.md`.

### Resulting `handleWhatsAppMessage` call

```typescript
await handleWhatsAppMessage(supabase, config, {
  phone: message.phone,
  remoteJid: message.remoteJid,
  text: message.text,
  pushName: message.pushName,
  messageId: message.messageId,
  institutionId: resolved.institutionId,
  appUrl: env.NEXT_PUBLIC_APP_URL,
  document: message.document,
  isNewUser: resolved.isNewUser,
  claimToken: resolved.claimToken ?? null,
});
```

### `resolveInstitution` helper (keep in webhook route file or extract to `src/lib/whatsapp/resolve.ts`)

```typescript
async function resolveInstitution(
  supabase: SupabaseClient<Database>,
  phone: string,
  pushName: string | null,
): Promise<{ institutionId: string; isNewUser: boolean; claimToken?: string }> {
  // Global phone lookup — no institution_id filter.
  const { data: existing } = await (supabase as any)
    .from("whatsapp_contacts")
    .select("institution_id")
    .eq("phone", phone)
    .maybeSingle();

  if (existing) {
    return { institutionId: existing.institution_id as string, isNewUser: false };
  }

  return autoCreateInstitution(supabase, phone, pushName);
}
```

---

## Task 4: Handler — onboarding conversation

**File:** `src/lib/whatsapp/handler.ts`

### 4a. Update `HandleMessageInput` interface

```typescript
interface HandleMessageInput {
  phone: string;
  remoteJid?: string;
  text: string;
  pushName: string | null;
  messageId: string;
  institutionId: string;
  appUrl: string;
  document?: DocumentInfo | null;
  isNewUser?: boolean;        // true for first-ever message from this phone
  claimToken?: string | null; // the generated claim token (new users only)
}
```

### 4b. Returning user greeting

After step 1 (verify institution) and step 2 (find/create contact), and **before** routing to document pipeline or chat:

```typescript
// Greeting — returning users only (not new users who get the onboarding flow).
if (!input.isNewUser && conversationIsNew) {
  const greeting = `Hi ${contact.displayName ?? pushName ?? "there"}, ${institution.name}. How can I help you?`;
  await sendText(config, replyTo, greeting);
}
```

Where `conversationIsNew` is `true` when no active conversation was found in step 3 (a new session for a returning user).

### 4c. New user: welcome message

When `input.isNewUser === true`:

```typescript
const welcomeMsg =
  `Hi ${pushName ?? "there"}! I'm JARVIS from coursefile.ai. ` +
  `I help lecturers generate 7 MQA-quality coursefiles from your Table 4. ` +
  `You get 2 free generations to try it out.\n\n` +
  `Before we start, what is your institution name?`;
await sendText(config, replyTo, welcomeMsg);
// Store as first assistant message in conversation, then return.
return;
```

### 4d. Onboarding state machine — `handleOnboarding()`

Extract this logic into a separate async function to keep `handleWhatsAppMessage` manageable. Signature:

```typescript
async function handleOnboarding(
  supabase: SupabaseClient<Database>,
  config: EvolutionConfig,
  input: HandleMessageInput,
  institutionId: string,
  institution: { id: string; name: string },
  conversationId: string,
  replyTo: string,
): Promise<"done" | "in_progress">
```

**State detection logic (checked in order, no explicit step counter):**

| Step | Condition | Action |
|---|---|---|
| 1. Need institution name | `institution.name` ends with `"'s Institution"` | Use LLM to extract institution name from reply → `UPDATE institutions SET name = $name` → ask for programme |
| 2. Need programme | `SELECT COUNT(*) FROM programmes WHERE institution_id = $id` returns 0 | Use LLM to parse `{code, name}` from reply → INSERT programme → ask for course |
| 3. Need course | `SELECT COUNT(*) FROM courses WHERE institution_id = $id` returns 0 | Use LLM to parse `{code, name}` from reply → INSERT course → complete onboarding |
| 4. All done | All checks pass | `UPDATE tenant_config SET onboarding_complete = true` → send welcome summary + claim link → return `"done"` |

**Call site in `handleWhatsAppMessage`:** right after step 2 (contact found/created), check `tenantConfig.onboardingComplete`. If `false`, call `handleOnboarding()`. If it returns `"done"`, continue to normal flow. If `"in_progress"`, return early.

```typescript
// After contact upsert, before conversation creation:
const { getTenantConfig } = await import("@/lib/tenant/config");
const tenantConfig = await getTenantConfig(supabase, institutionId);
if (tenantConfig && !tenantConfig.onboardingComplete) {
  // If a document arrives mid-onboarding: process it normally, then remind.
  if (input.document) {
    // Fall through to document pipeline — will process doc normally.
    // After pipeline, send a gentle reminder (see §4e).
  } else {
    const result = await handleOnboarding(supabase, config, input, institutionId, institution, conversationId, replyTo);
    if (result === "in_progress") return;
    // "done" → fall through to normal flow for this message.
  }
}
```

### 4e. JARVIS LLM parsing helpers

Add a small helper `parseWithJarvis<T>(prompt: string, text: string): Promise<T | null>`:

```typescript
async function parseWithJarvis<T>(systemPrompt: string, userText: string): Promise<T | null> {
  try {
    const provider = getLlmProvider();
    let full = "";
    for await (const event of provider.streamChat({
      system: systemPrompt,
      messages: [{ role: "user", content: userText }],
    })) {
      if (event.type === "text") full += event.text;
    }
    // Strip markdown code fences if present.
    const json = full.trim().replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}
```

**Institution name extraction:**

```typescript
const result = await parseWithJarvis<{ name: string }>(
  "Extract the institution name from the user's message. Return ONLY valid JSON: {\"name\": \"<institution name>\"}. If unclear, use the whole message as the name.",
  text,
);
```

**Programme parsing:**

```typescript
const result = await parseWithJarvis<{ code: string; name: string }>(
  "Extract a programme code and name from the user's message. Examples: 'MBA' → {code:'MBA',name:'Master of Business Administration'}, 'Diploma in IT' → {code:'DIT',name:'Diploma in Information Technology'}. Return ONLY valid JSON: {\"code\": \"...\", \"name\": \"...\"}.",
  text,
);
```

**Course parsing:**

```typescript
const result = await parseWithJarvis<{ code: string; name: string }>(
  "Extract a course code and name from the user's message. Examples: 'MBA1123 Accounting and Finance' → {code:'MBA1123',name:'Accounting and Finance'}. If no code is given, invent a reasonable one. Return ONLY valid JSON: {\"code\": \"...\", \"name\": \"...\"}.",
  text,
);
```

### 4f. Onboarding completion message

After all three steps are done:

```typescript
const claimUrl = input.claimToken
  ? `${input.appUrl}/claim/${input.claimToken}`
  : `${input.appUrl}/signup`;

await sendText(config, replyTo,
  `All set! Here's your workspace:\n` +
  `Institution: ${updatedInstitutionName}\n` +
  `Programme: ${programmeName}\n` +
  `Course: ${courseCode} — ${courseName}\n` +
  `2 free generations available.\n\n` +
  `Send me a Table 4 (PDF, Word, or Excel) to generate your coursefiles.\n\n` +
  `Access your workspace online:\n${claimUrl}`
);
```

### 4g. Document received during onboarding

After the pipeline completes for a mid-onboarding document upload, append:

```typescript
if (tenantConfig && !tenantConfig.onboardingComplete) {
  await sendText(config, replyTo,
    "By the way, what is your institution name? I need it to organise your files."
  );
}
```

---

## Task 5: Claim page

**File:** `src/app/claim/[token]/page.tsx`

### Page is a Server Component

Uses `createClient()` (user-scoped) to check auth, and service-role for token validation and institution join.

### Logic

```
1. Validate token:
   - Query whatsapp_claim_tokens WHERE token = $token
   - If not found → show "Invalid link" error card
   - If claimed_at IS NOT NULL → show "Already claimed" card with sign-in link
   - If expires_at < now() → show "Link expired" card with fresh signup link

2. Check auth:
   - If not logged in → show "Sign up to access your workspace" card
     - "Create account" button → href="/signup?claim={token}"
     - "Sign in" button → href="/login?redirect=/claim/{token}"
   - Preserve token in URL through the auth flow

3. If logged in:
   - Use service-role client for the join (bypasses RLS)
   - INSERT INTO memberships (institution_id, user_id, role='owner') ON CONFLICT DO NOTHING
   - UPDATE whatsapp_contacts SET user_id = $userId WHERE phone = $phone AND institution_id = $institutionId
   - UPDATE whatsapp_claim_tokens SET claimed_at = now() WHERE token = $token
   - redirect("/workspace")
```

### Edge cases

| Scenario | UI |
|---|---|
| Token not found | "This link is invalid. Sign up fresh at [coursefile.ai](/signup)" |
| Token already claimed | "This workspace is already claimed. [Sign in](/login) to access it." |
| Token expired (>30 days) | "This link has expired. [Sign up fresh](/signup)" |
| User already has an institution | "You already have a workspace. [Go to workspace](/workspace)" — no merge for now |
| Join succeeds | Redirect to `/workspace` |

### Post-login redirect

The signup/login pages must read the `?claim=` query param and redirect back to `/claim/[token]` after auth. Check if this is already handled generically by the `?redirect=` param in the existing auth flow. If so, use `redirect=/claim/{token}` instead of `claim={token}` on the login URL.

---

## Task 6: Phone match on web signup

**File:** `src/app/workspace/onboarding/page.tsx` (or the server action that creates the institution)

### Where to hook in

After the user creates their institution (the `OnboardingForm` server action fires), or as a step in the onboarding page itself before they submit:

1. Read `profile.phone` (or prompt for phone number if not set)
2. Query: `SELECT wc.institution_id, i.name FROM whatsapp_contacts wc JOIN institutions i ON i.id = wc.institution_id WHERE wc.phone = $phone AND wc.user_id IS NULL LIMIT 1`
3. If a match is found, show a banner/modal: "We found a workspace created via WhatsApp for this phone. Join it?"
4. If accepted: INSERT membership (owner), UPDATE `whatsapp_contacts.user_id`, redirect to workspace

### Notes

- `profiles` table does not currently have a `phone` column — this Task is **blocked** until a phone field is added to profiles or collected during signup. Mark it as a follow-on task unless phone is already captured during Google OAuth.
- If phone is not available on the profile, skip this task and rely on the claim link flow only.
- Record the decision in `docs/DECISIONS.md`.

---

## Implementation order

1. **Task 1** (migration) — foundation for everything else
2. **Task 2** (types + config) — required by Tasks 3 and 4
3. **Task 3** (webhook) — changes the entry point; can be tested end-to-end immediately after
4. **Task 4** (handler) — onboarding conversation
5. **Task 5** (claim page) — independent, can be built in parallel with Task 4
6. **Task 6** (phone match) — blocked on phone field in profiles; defer if not available

---

## Cross-cutting concerns

### Slug generation for auto-created institutions

`institutions.slug` has a `NOT NULL UNIQUE` constraint with a strict regex. Use a deterministic but collision-resistant approach:

```typescript
function generateSlug(pushName: string | null, phone: string): string {
  const base = (pushName ?? "user")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "user";
  const suffix = phone.slice(-6); // last 6 digits for uniqueness
  return `${base}-${suffix}`;
}
```

On conflict (unlikely but possible), retry with an additional random 4-char hex suffix.

### `created_by` FK on institutions

The service-role client bypasses RLS but not FK constraints. `institutions.created_by` references `auth.users(id)`. Solutions ranked by preference:

1. **Add `WHATSAPP_SYSTEM_USER_ID` env var** — a real service account user UUID. The webhook inserts with this UUID as `created_by`. Add to `src/lib/env.ts` as `z.uuid().optional()`.
2. **Allow NULL** — add a migration: `ALTER TABLE institutions ALTER COLUMN created_by DROP NOT NULL`. Simple but loses audit trail for auto-created rows.
3. **Insert a system user** — create a fixed UUID user in a seed migration. Most correct but most overhead.

Default to option 1. Record in `docs/DECISIONS.md`.

### Supabase type safety

After `pnpm db:types`, the `whatsapp_claim_tokens` table will have typed rows. Remove `as any` casts in the new code and use typed queries. Existing `as any` casts in `handler.ts` are acceptable for now (tracked in PROGRESS.md).

### Generation limit for Free tier (auto-created)

`TIER_LIMITS.free.maxGenerations = 2`. The spec says "2 total generations, not monthly". The current `getMonthlyGenerationCount` query uses a monthly window. After this feature ships, verify whether the Free tier limit should be lifetime vs monthly — this may require a separate `docs/DECISIONS.md` entry and a query change.

### No religious greetings

All JARVIS messages in the onboarding flow must use neutral greetings ("Hi [name]", "All set!") — no "Assalamualaikum" or similar. Enforce this in the message strings, not in the LLM prompt.

---

## Tests to write

### Unit tests (`tests/unit/whatsapp-auto-registration.test.ts`)

- [ ] `resolveInstitution` returns existing institution when phone found
- [ ] `resolveInstitution` calls `autoCreateInstitution` when phone not found
- [ ] `autoCreateInstitution` creates institution, tenant_config, contact, and claim token
- [ ] `handleOnboarding` returns `"in_progress"` when institution name still needs collecting
- [ ] `handleOnboarding` returns `"in_progress"` when programme still missing
- [ ] `handleOnboarding` returns `"done"` after all three steps collected
- [ ] `parseWithJarvis` strips markdown code fences before JSON.parse
- [ ] `generateSlug` produces valid slug regex output for edge-case names
- [ ] Claim token validation: expired token detected correctly
- [ ] Claim token validation: claimed token detected correctly

### E2E test (`tests/e2e/whatsapp-claim.spec.ts`)

- [ ] New phone → webhook → auto-create → claim link → unauthenticated user sees signup prompt
- [ ] Authenticated user opens claim link → joins institution → redirected to `/workspace`
- [ ] Expired token → shows expiry message

---

## Verification checklist

Run before marking each task done:

```bash
pnpm typecheck   # no new TypeScript errors
pnpm lint        # no lint failures
pnpm test        # unit tests pass
pnpm test:db     # RLS pgTAP tests pass (after migration)
```

Run before merging:

```bash
pnpm verify      # lint + typecheck + unit tests
pnpm test:e2e    # full E2E suite
```
