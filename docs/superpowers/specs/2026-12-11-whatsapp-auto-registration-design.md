# WhatsApp Auto-Registration — Design Spec

**Goal:** When an unregistered WhatsApp number messages coursefile.ai, auto-create a Free tier institution through a conversational onboarding with JARVIS, then let the user claim their workspace on the web via phone match or claim link.

**Architecture:** The WhatsApp webhook handler checks if the phone number exists in `whatsapp_contacts`. If not, it creates an institution + tenant_config (Free tier) + contact, then runs a multi-turn onboarding conversation to collect institution name, programme, and course. A claim token is generated for web account linking.

**Tech Stack:** Existing WhatsApp handler (`src/lib/whatsapp/handler.ts`), Supabase (institutions, tenant_config, whatsapp_contacts, programmes, courses), JARVIS LLM for natural language parsing.

---

## 1. Message Arrival Flow

```
Message arrives with phone number
    │
    ├── Phone found in whatsapp_contacts?
    │   ├── YES → Load institution
    │   │   → "Hi [name], [Institution Name]. How can I help you?"
    │   │   → Route to JARVIS (existing flow)
    │   │
    │   └── NO → New user
    │       → Auto-create institution (temp name: "{pushName}'s Institution")
    │       → Auto-create tenant_config (Free tier, 2 generations, onboarding_complete=false)
    │       → Auto-create whatsapp_contact (linked to new institution)
    │       → Generate claim token (random 32-char, expires 30 days)
    │       → Send: "Hi [pushName]! I'm JARVIS from coursefile.ai..."
    │       → Send: "Before we start, what is your institution name?"
    │
    ├── onboarding_complete = false?
    │   → JARVIS handles onboarding conversation (Section 3)
    │
    └── onboarding_complete = true?
        → Normal flow (chat with JARVIS or process document)
```

## 2. Data Model Changes

### New column on `tenant_config`
```sql
ALTER TABLE tenant_config ADD COLUMN onboarding_complete boolean NOT NULL DEFAULT true;
```
Default `true` so existing institutions aren't affected. Only WhatsApp auto-created institutions get `false`.

### New table: `whatsapp_claim_tokens`
```sql
CREATE TABLE whatsapp_claim_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  phone text NOT NULL,
  token text NOT NULL UNIQUE,
  claimed_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE whatsapp_claim_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY claim_tokens_public ON whatsapp_claim_tokens FOR SELECT TO authenticated USING (true);
```

### No changes to existing tables
- `institutions` — already has `name`
- `whatsapp_contacts` — already has `phone`, `display_name`, `user_id` (nullable)
- `programmes` / `courses` — already exist
- `tenant_config` — already has `tier`

## 3. Onboarding Conversation Logic

State is detected by checking data, not an explicit step counter:

| Check | Condition | Action |
|---|---|---|
| Need institution name | `institution.name` ends with `'s Institution` | User's reply → update `institutions.name` → ask for programme |
| Need programme | 0 programmes in institution | JARVIS parses code + name from reply → create programme → ask for course |
| Need course | 0 courses in institution | JARVIS parses code + name from reply → create course → complete onboarding |
| All done | All checks pass | Set `onboarding_complete = true` → send welcome + claim link |

**JARVIS parses free text naturally** — "MBA" becomes `{code: "MBA", name: "Master of Business Administration"}`. "MBA1123 Accounting and Finance" becomes `{code: "MBA1123", name: "Accounting and Finance"}`.

**If user sends a document before onboarding is complete:**
- Accept and process it (use temporary institution name)
- Remind them: "I've started processing. By the way, what's your institution name?"

**If user skips a question:**
- JARVIS answers normally, then gently reminds about the pending question

## 4. Returning User Greeting

When a known phone number messages:
```
"Hi [display_name], [institution.name]. How can I help you?"
```

Then routes to normal JARVIS flow — chat or document processing.

## 5. Claim Flow (Web Registration)

### Path A: Claim link
1. User clicks `coursefile.ai/claim/{token}` from WhatsApp
2. Not logged in → redirect to `/signup?claim={token}`
3. After signup/login → validate token (not expired, not claimed)
4. Auto-join institution as `owner` role
5. Set `whatsapp_contacts.user_id` to link accounts
6. Set `claimed_at` on token
7. Redirect to `/workspace`

### Path B: Phone match
1. User signs up on web normally (Google OAuth)
2. During onboarding, check: does any `whatsapp_contacts.phone` match?
3. If match found and `user_id` is null → prompt: "We found a workspace created via WhatsApp. Join it?"
4. If yes → auto-join as owner, link accounts

### Edge cases
| Scenario | Handling |
|---|---|
| Token expired (>30 days) | "This link has expired. Sign up fresh at coursefile.ai" |
| Token already claimed | "This workspace is already claimed. Sign in to access it." |
| User already has an institution | Show message, defer merge to future |
| Multiple WhatsApp numbers | Each creates separate institution |

## 6. Files Changed

### New files
- `src/app/claim/[token]/page.tsx` — Claim page (validates token, joins institution)
- `supabase/migrations/2026121100000_whatsapp_auto_registration.sql` — Schema changes

### Modified files
- `src/app/api/whatsapp/webhook/route.ts` — Replace `WHATSAPP_DEFAULT_INSTITUTION_ID` with phone lookup + auto-create
- `src/lib/whatsapp/handler.ts` — Add onboarding conversation logic, returning user greeting
- `src/lib/tenant/config.ts` — Add `onboarding_complete` to TenantConfig type
- `src/lib/tenant/types.ts` — Add `onboardingComplete` field

### Removed
- `WHATSAPP_DEFAULT_INSTITUTION_ID` env var — no longer needed

## 7. Example Conversation

```
USER: hi
JARVIS: Hi Eman! I'm JARVIS from coursefile.ai. I help lecturers 
        generate 7 MQA-quality coursefiles from your Table 4.
        You get 2 free generations to try it out.
        Before we start, what is your institution name?

USER: Innovative University College
JARVIS: Got it — Innovative University College.
        What programme do you teach? (e.g., MBA, Diploma in IT)

USER: MBA
JARVIS: MBA programme noted.
        And the course code and name? (e.g., MBA1123 Accounting and Finance)

USER: MBA1123 Accounting and Finance for Decision Making
JARVIS: All set! Here's your workspace:
        🏛 Innovative University College
        📚 MBA → MBA1123 Accounting and Finance
        🎯 2 free generations available
        Send me a Table 4 (PDF, Word, or Excel) to generate your coursefiles.
        Access your documents online: coursefile.ai/claim/a8f3x9...

USER: [attaches TABLE 4_1123.pdf]
JARVIS: Received your document. Analyzing...
        [normal generation flow]
```

## 8. Constraints

- No religious greetings — neutral "Hi [name]" only
- Free tier limit enforced — 2 total generations, not monthly
- Claim token expires after 30 days
- JARVIS uses LLM to parse institution/programme/course from free text — no rigid format required
- Document upload accepted even during onboarding (graceful)
- `WHATSAPP_DEFAULT_INSTITUTION_ID` env var removed — no longer a single default
