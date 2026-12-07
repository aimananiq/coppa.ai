# V2 Frontend & Integration — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebrand landing page to coursefile.ai, add onboarding flow (WhatsApp pairing + Google Drive OAuth), revamp workspace with tenant settings (WhatsApp, Drive, API key, subscription), and wire the new pipeline into the WhatsApp handler.

**Architecture:** New pages follow existing Next.js App Router patterns with server components, Supabase RLS, and the existing sidebar/settings layout. Google Drive OAuth uses a new callback route. The WhatsApp handler routes to the tenant's pipeline based on tenant_config.

**Tech Stack:** Next.js 16 (App Router), React 19, Tailwind 4, shadcn/ui, Supabase Auth, Lucide icons, i18n dictionaries.

**Spec:** `docs/superpowers/specs/2026-12-08-v2-multi-tenant-foundation-design.md`
**Backend Plan:** `docs/superpowers/plans/2026-12-08-v2-backend-foundation.md` (completed)

---

## File Structure

### New files

```
src/app/api/google/callback/route.ts       — Google Drive OAuth callback handler
src/app/workspace/settings/whatsapp/page.tsx — WhatsApp pairing settings page
src/app/workspace/settings/drive/page.tsx    — Google Drive connection settings page
src/app/workspace/settings/subscription/page.tsx — Subscription tier management
src/app/workspace/upload/page.tsx            — Upload Table 4 via web (triggers pipeline)
src/app/workspace/coursefiles/[id]/edit/[docType]/page.tsx — Tiptap editor for one document
```

### Modified files

```
src/app/page.tsx                             — Rebrand COPPA.ai → coursefile.ai
src/lib/i18n/dictionaries.ts                — Add new translation keys
src/components/app/sidebar.tsx               — Update nav for v2 (upload, settings subnav)
src/app/workspace/settings/layout.tsx        — Add WhatsApp, Drive, Subscription tabs
src/app/workspace/coursefiles/page.tsx        — Enhance with upload button, tier usage
src/app/workspace/coursefiles/[id]/page.tsx   — Add edit links, Drive status, re-generate
src/lib/whatsapp/handler.ts                  — Route to tenant pipeline via tenant_config
```

---

## Task 1: Landing Page Rebrand

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/lib/i18n/dictionaries.ts`

- [ ] **Step 1: Update i18n dictionary — rebrand copy**

In `src/lib/i18n/dictionaries.ts`, find the `landing.*` keys and update:

```typescript
// In the 'en' dictionary:
"landing.badge": "AI Academic Compliance System",  // change to:
"landing.badge": "AI Coursefile Generation",

"landing.title": "Curriculum documents,\ndrafted with rigour.",  // change to:
"landing.title": "Coursefiles generated\nto MQA standard.",

"landing.subtitle": "COPPA.ai gives lecturers...",  // change to:
"landing.subtitle": "coursefile.ai generates 7 MQA-quality academic documents from your Table 4 — grounded in Q1 research, validated against COPPA standards, delivered to your Google Drive.",
```

Add similar changes in the `ms` dictionary for Bahasa Melayu.

Also add new keys for the features section to reflect v2:

```typescript
"landing.feature1.title": "Upload & Generate",
"landing.feature1.desc": "Send your Table 4 via WhatsApp or upload on the web. 7 documents generated in minutes with 90+ quality score.",
"landing.feature2.title": "MQA Compliance Built In",
"landing.feature2.desc": "Every document validated against COPPA standards. CQI triggers checked automatically. Scoring loop retries until quality target is met.",
"landing.feature3.title": "Your Drive, Your Files",
"landing.feature3.desc": "Generated PDFs delivered straight to your Google Drive. Edit in the web workspace. Export anytime.",
```

- [ ] **Step 2: Update landing page component**

In `src/app/page.tsx`:
- Change logo text from "COPPA.ai" to "coursefile.ai" (find the Logo component usage or text)
- Update the hero CTA from "Create your workspace" to "Get started free"
- Remove or update the agent showcase section (the 7 named agents) — replace with a simpler "How it works" section showing: Upload → Generate → Review → Submit

- [ ] **Step 3: Verify page renders**

Run: `pnpm dev` and check `http://localhost:3000`
Expected: Landing page shows "coursefile.ai" branding with updated copy.

- [ ] **Step 4: Commit**

```bash
git add src/app/page.tsx src/lib/i18n/dictionaries.ts
git commit -m "feat: rebrand landing page from COPPA.ai to coursefile.ai"
```

---

## Task 2: Settings Layout — Add New Tabs

**Files:**
- Modify: `src/app/workspace/settings/layout.tsx`
- Modify: `src/lib/i18n/dictionaries.ts`

- [ ] **Step 1: Add i18n keys for new settings tabs**

```typescript
// Add to 'en' dictionary:
"settings.nav.whatsapp": "WhatsApp",
"settings.nav.drive": "Google Drive",
"settings.nav.subscription": "Subscription",

// Add to 'ms' dictionary:
"settings.nav.whatsapp": "WhatsApp",
"settings.nav.drive": "Google Drive",
"settings.nav.subscription": "Langganan",
```

- [ ] **Step 2: Add nav links to settings layout**

Read `src/app/workspace/settings/layout.tsx`. Find the NavLink list and add after the existing links:

```tsx
<NavLink href="/workspace/settings/whatsapp">
  <Smartphone className="size-4" aria-hidden /> {t("settings.nav.whatsapp")}
</NavLink>
<NavLink href="/workspace/settings/drive">
  <HardDrive className="size-4" aria-hidden /> {t("settings.nav.drive")}
</NavLink>
<NavLink href="/workspace/settings/subscription">
  <CreditCard className="size-4" aria-hidden /> {t("settings.nav.subscription")}
</NavLink>
```

Import `Smartphone`, `HardDrive`, `CreditCard` from `lucide-react`.

- [ ] **Step 3: Commit**

```bash
git add src/app/workspace/settings/layout.tsx src/lib/i18n/dictionaries.ts
git commit -m "feat: add WhatsApp, Drive, Subscription tabs to settings"
```

---

## Task 3: WhatsApp Settings Page

**Files:**
- Create: `src/app/workspace/settings/whatsapp/page.tsx`

- [ ] **Step 1: Create the page**

A server component that:
1. Gets current user and membership via `getCurrentUser()` + `requireMembership()`
2. Gets tenant config via `getTenantConfig(supabase, membership.institutionId)`
3. If no tenant config exists, creates one via `createTenantConfig()`
4. Displays WhatsApp connection status:
   - If `connected`: shows phone number, "Connected" badge, last active time, "Disconnect" button
   - If `disconnected`: shows "Connect WhatsApp" form with phone number input + "Get Pairing Code" button
   - If `pairing`: shows pairing code and instructions

```typescript
// src/app/workspace/settings/whatsapp/page.tsx
import "server-only";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getTenantConfig, createTenantConfig } from "@/lib/tenant/config";

export default async function WhatsAppSettingsPage() {
  const membership = await requireMembership();
  const supabase = await createClient();
  
  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">WhatsApp Connection</h2>
        <p className="text-sm text-muted-foreground">
          Connect a WhatsApp number to generate coursefiles via chat.
        </p>
      </div>

      {config.wahaStatus === "connected" ? (
        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-green-500" />
            <span className="font-medium">Connected</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Phone: {config.wahaPhone ?? "Unknown"}
          </p>
          {config.wahaLastActive && (
            <p className="text-sm text-muted-foreground">
              Last active: {new Date(config.wahaLastActive).toLocaleString()}
            </p>
          )}
        </div>
      ) : (
        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-gray-400" />
            <span className="font-medium">Not connected</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Enter your WhatsApp phone number to connect. You will receive a pairing code.
          </p>
          <p className="text-xs text-muted-foreground">
            After pairing, send Table 4 files to this number for coursefile generation.
          </p>
        </div>
      )}
    </div>
  );
}
```

Note: The pairing flow (phone input → call WAHA → show code) needs a server action or API route. For v2, the page shows status only. The actual pairing action will be wired via a client component form in a follow-up.

- [ ] **Step 2: Verify page renders**

Run: `pnpm dev`, navigate to `/workspace/settings/whatsapp`
Expected: Page shows connection status.

- [ ] **Step 3: Commit**

```bash
git add src/app/workspace/settings/whatsapp/
git commit -m "feat: add WhatsApp settings page with connection status"
```

---

## Task 4: Google Drive Settings Page + OAuth Callback

**Files:**
- Create: `src/app/workspace/settings/drive/page.tsx`
- Create: `src/app/api/google/callback/route.ts`

- [ ] **Step 1: Create Drive settings page**

```typescript
// src/app/workspace/settings/drive/page.tsx
import "server-only";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getTenantConfig, createTenantConfig } from "@/lib/tenant/config";

export default async function DriveSettingsPage() {
  const membership = await requireMembership();
  const supabase = await createClient();
  
  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  // Build OAuth URL if not connected
  let authUrl: string | null = null;
  if (!config.googleDriveConnected) {
    try {
      const { getAuthUrl } = await import("@/lib/google/oauth");
      authUrl = getAuthUrl(membership.institutionId);
    } catch {
      // Google OAuth not configured
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Google Drive</h2>
        <p className="text-sm text-muted-foreground">
          Connect Google Drive to automatically save generated PDFs.
        </p>
      </div>

      {config.googleDriveConnected ? (
        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-green-500" />
            <span className="font-medium">Connected</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Generated PDFs are saved to your Coursefile.ai folder in Google Drive.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-gray-400" />
            <span className="font-medium">Not connected</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Connect Google Drive to save generated coursefiles automatically.
            We only access files created by coursefile.ai — not your other files.
          </p>
          {authUrl ? (
            <a href={authUrl} className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              Connect Google Drive
            </a>
          ) : (
            <p className="text-xs text-muted-foreground">Google Drive integration is not configured.</p>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Create OAuth callback route**

```typescript
// src/app/api/google/callback/route.ts
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exchangeCode } from "@/lib/google/oauth";
import { updateTenantConfig } from "@/lib/tenant/config";
import { DriveManager } from "@/lib/google/drive";
import { log } from "@/lib/log";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state"); // institution ID
  const error = url.searchParams.get("error");

  if (error || !code || !state) {
    log.error("google.oauth_callback_failed", { error, hasCode: !!code, hasState: !!state });
    redirect("/workspace/settings/drive?error=auth_failed");
  }

  try {
    const tokens = await exchangeCode(code);
    const supabase = await createClient();

    // Create the root folder in Drive
    const drive = new DriveManager(tokens.refreshToken, tokens.accessToken, tokens.expiresAt);
    const folder = await drive.createFolder("Coursefile.ai");

    // Save to tenant config
    await updateTenantConfig(supabase, state, {
      google_drive_token: tokens.refreshToken,
      google_drive_folder_id: folder.id,
      google_drive_connected: true,
    });

    log.info("google.drive_connected", { institutionId: state, folderId: folder.id });
    redirect("/workspace/settings/drive?success=1");
  } catch (err) {
    log.error("google.oauth_exchange_failed", { err });
    redirect("/workspace/settings/drive?error=exchange_failed");
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add src/app/workspace/settings/drive/ src/app/api/google/callback/
git commit -m "feat: add Google Drive settings page with OAuth callback"
```

---

## Task 5: Subscription Settings Page

**Files:**
- Create: `src/app/workspace/settings/subscription/page.tsx`

- [ ] **Step 1: Create subscription page**

```typescript
// src/app/workspace/settings/subscription/page.tsx
import "server-only";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getTenantConfig, createTenantConfig } from "@/lib/tenant/config";
import { getMonthlyGenerationCount } from "@/lib/tenant/events";
import { TIER_LIMITS, type Tier } from "@/lib/tenant/types";

const TIER_INFO: Record<Tier, { name: string; price: string; desc: string }> = {
  free: { name: "Free", price: "RM0", desc: "2 generations/month, web only" },
  basic: { name: "Basic", price: "RM9.90/mo", desc: "10 generations, WhatsApp + Drive + Editor" },
  pro: { name: "Pro", price: "RM29.90/mo", desc: "Unlimited generations, max retries, priority support" },
};

export default async function SubscriptionPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) config = await createTenantConfig(supabase, membership.institutionId);

  const used = await getMonthlyGenerationCount(supabase, membership.institutionId);
  const limits = TIER_LIMITS[config.tier];
  const remaining = limits.maxGenerations === -1 ? "Unlimited" : `${Math.max(0, limits.maxGenerations - used)}`;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Subscription</h2>
        <p className="text-sm text-muted-foreground">Manage your plan and usage.</p>
      </div>

      <div className="rounded-lg border p-4 space-y-2">
        <h3 className="font-medium">Current Plan: {TIER_INFO[config.tier].name}</h3>
        <p className="text-sm text-muted-foreground">{TIER_INFO[config.tier].desc}</p>
        <p className="text-sm">
          Generations this month: <span className="font-medium">{used}</span>
          {" · "}Remaining: <span className="font-medium">{remaining}</span>
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {(Object.entries(TIER_INFO) as Array<[Tier, typeof TIER_INFO.free]>).map(([tier, info]) => (
          <div key={tier} className={`rounded-lg border p-4 space-y-2 ${tier === config.tier ? "border-primary bg-primary/5" : ""}`}>
            <h4 className="font-semibold">{info.name}</h4>
            <p className="text-2xl font-bold">{info.price}</p>
            <p className="text-sm text-muted-foreground">{info.desc}</p>
            <ul className="text-sm space-y-1">
              <li>Quality target: {TIER_LIMITS[tier].qualityTarget}+</li>
              <li>Max retries: {TIER_LIMITS[tier].maxRetries === 0 ? "None" : TIER_LIMITS[tier].maxRetries}</li>
              <li>References: {TIER_LIMITS[tier].maxRefs} Q1 papers</li>
            </ul>
            {tier === config.tier ? (
              <span className="inline-block text-xs font-medium text-primary">Current plan</span>
            ) : (
              <span className="inline-block text-xs text-muted-foreground">Coming soon</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/workspace/settings/subscription/
git commit -m "feat: add subscription settings page with tier comparison and usage tracking"
```

---

## Task 6: Web Upload Page

**Files:**
- Create: `src/app/workspace/upload/page.tsx`
- Modify: `src/components/app/sidebar.tsx`

- [ ] **Step 1: Add upload nav item to sidebar**

In `src/components/app/sidebar.tsx`, find the nav section and add after Dashboard:

```tsx
<NavLink href="/workspace/upload">
  <Upload className="size-4" aria-hidden /> {t("nav.upload")}
</NavLink>
```

Import `Upload` from `lucide-react`.

Add i18n keys:
```typescript
"nav.upload": "Upload Table 4",
// ms:
"nav.upload": "Muat Naik Jadual 4",
```

- [ ] **Step 2: Create upload page**

```typescript
// src/app/workspace/upload/page.tsx
import "server-only";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getTenantConfig, createTenantConfig } from "@/lib/tenant/config";
import { getMonthlyGenerationCount } from "@/lib/tenant/events";
import { TIER_LIMITS } from "@/lib/tenant/types";

export default async function UploadPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) config = await createTenantConfig(supabase, membership.institutionId);

  const used = await getMonthlyGenerationCount(supabase, membership.institutionId);
  const limits = TIER_LIMITS[config.tier];
  const canGenerate = limits.maxGenerations === -1 || used < limits.maxGenerations;

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Generate Coursefiles</h1>
        <p className="text-muted-foreground">
          Upload a Table 4 (PDF, DOCX, or XLSX) to generate 7 MQA-quality documents.
        </p>
      </div>

      {!canGenerate ? (
        <div className="rounded-lg border border-yellow-500/50 bg-yellow-500/10 p-4">
          <p className="text-sm font-medium">Generation limit reached</p>
          <p className="text-sm text-muted-foreground">
            You have used {used}/{limits.maxGenerations} generations this month.
            Upgrade your plan in Settings → Subscription.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border-2 border-dashed p-12 text-center space-y-4">
          <p className="text-lg font-medium">Drop your Table 4 here</p>
          <p className="text-sm text-muted-foreground">PDF, DOCX, or XLSX (max 10 MB)</p>
          <p className="text-xs text-muted-foreground">
            {limits.maxGenerations === -1
              ? `Unlimited generations · Quality target: ${limits.qualityTarget}+`
              : `${limits.maxGenerations - used} generations remaining · Quality target: ${limits.qualityTarget}+`}
          </p>
        </div>
      )}

      <div className="rounded-lg border p-4 space-y-2">
        <h3 className="font-medium text-sm">What happens next</h3>
        <ol className="text-sm text-muted-foreground space-y-1 list-decimal list-inside">
          <li>Your Table 4 is analysed and course data extracted</li>
          <li>Q1 academic references searched from OpenAlex</li>
          <li>7 documents generated with quality validation</li>
          <li>PDFs saved to your Google Drive (if connected)</li>
          <li>Results appear on your Coursefiles dashboard</li>
        </ol>
      </div>
    </div>
  );
}
```

Note: The actual file upload client component (drag-drop, progress, API call) is a follow-up. This page provides the structure and tier checking.

- [ ] **Step 3: Commit**

```bash
git add src/app/workspace/upload/ src/components/app/sidebar.tsx src/lib/i18n/dictionaries.ts
git commit -m "feat: add web upload page with tier limit checking"
```

---

## Task 7: Enhance Coursefiles Dashboard

**Files:**
- Modify: `src/app/workspace/coursefiles/page.tsx`
- Modify: `src/app/workspace/coursefiles/[id]/page.tsx`

- [ ] **Step 1: Enhance dashboard with upload button and usage**

Read the existing `src/app/workspace/coursefiles/page.tsx` and add:
- An "Upload Table 4" link button at the top (href to `/workspace/upload`)
- Tier usage indicator (generations used / total)
- Drive connection status badge per generation (if Drive URL exists)
- Quality score with colour coding (green 90+, yellow 70-89, red <70)

- [ ] **Step 2: Enhance detail page**

Read the existing `src/app/workspace/coursefiles/[id]/page.tsx` and add:
- "Edit" button per document that links to `/workspace/coursefiles/[id]/edit/[docType]`
- "Re-generate" button per document
- Drive folder link if available
- Detailed quality report (expand/collapse validation results)
- Display generation event data: tokens used, cost, duration

- [ ] **Step 3: Commit**

```bash
git add src/app/workspace/coursefiles/
git commit -m "feat: enhance coursefiles dashboard with upload button, usage, edit links"
```

---

## Task 8: Wire Pipeline into WhatsApp Handler

**Files:**
- Modify: `src/lib/whatsapp/handler.ts`

- [ ] **Step 1: Update handler to use tenant pipeline**

In `src/lib/whatsapp/handler.ts`, the document upload section (the section that starts with `if (documentText && input.document)`) should:

1. Look up the tenant's config from the institution ID
2. Check generation limits (monthly count vs tier max)
3. If over limit, reply: "Generation limit reached. Upgrade at coursefile.ai/workspace/settings/subscription"
4. Otherwise, call `runPipeline()` from `src/lib/coursefile/pipeline.ts` with the tenant config
5. Pass `sendText(config, replyTo, msg)` as the `onProgress` callback
6. After completion, send final summary with quality scores and Drive link

The key change: replace the existing generation section with a single `runPipeline()` call.

Read the current handler.ts document generation section to understand the existing code, then replace it.

**Important:** Keep the existing text chat section (section 8) unchanged — only the document upload section changes.

- [ ] **Step 2: Run tests**

Run: `npx vitest run tests/unit/whatsapp.test.ts`
Expected: Existing tests still pass.

- [ ] **Step 3: Run full verification**

Run: `pnpm verify`
Expected: All tests pass, 0 lint errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/whatsapp/handler.ts
git commit -m "feat: wire tenant pipeline into WhatsApp handler with tier limits and progress"
```

---

## Task 9: Full Verification

- [ ] **Step 1: Run full suite**

Run: `pnpm verify`
Expected: All tests pass, 0 errors.

- [ ] **Step 2: Commit any fixes**

```bash
git add -A
git commit -m "test: full verification pass for v2 frontend integration"
```

---

## Execution Summary

| Task | Description | Estimated Time |
|------|-------------|---------------|
| 1 | Landing page rebrand (COPPA.ai → coursefile.ai) | 15 min |
| 2 | Settings layout — add WhatsApp/Drive/Subscription tabs | 10 min |
| 3 | WhatsApp settings page | 10 min |
| 4 | Google Drive settings page + OAuth callback | 15 min |
| 5 | Subscription settings page | 10 min |
| 6 | Web upload page + sidebar nav | 15 min |
| 7 | Enhance coursefiles dashboard + detail | 15 min |
| 8 | Wire pipeline into WhatsApp handler | 20 min |
| 9 | Full verification | 10 min |
| **Total** | | **~120 min** |

**After this plan:** The system is fully functional for v2. Remaining items (actual file upload client component, WhatsApp pairing flow, billing automation) are iterative improvements on the working foundation.
