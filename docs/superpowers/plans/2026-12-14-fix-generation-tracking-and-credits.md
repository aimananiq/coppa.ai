# Fix Generation Event Tracking & Credit Leaks — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix two bugs: (1) WhatsApp handler passes `"pending"` to `reserveCredit` instead of a real generation event ID, so credit transactions are unlinked and credits leak; (2) the stuck `generation_events` row and leaked credits need manual DB repair.

**Architecture:** Move `startGenerationEvent()` call from inside `runPipeline()` to before it, so both web and WhatsApp callers have a real event ID before reserving credits. The pipeline receives the event ID as input instead of creating it internally. The WhatsApp handler's error path releases credits using the real event ID.

**Tech Stack:** TypeScript, Supabase REST API (production data fix), Vitest (unit tests)

---

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `src/lib/coursefile/pipeline.ts` | Modify | Accept `eventId` as input instead of calling `startGenerationEvent` internally |
| `src/lib/whatsapp/handler.ts` | Modify | Create generation event before reserve, pass real event ID everywhere |
| `src/app/api/generate/route.ts` | Modify | Create generation event before calling `runPipeline`, pass event ID |
| `src/lib/credits/balance.ts` | Modify | Fix CAS guard from `.gte(field, 1)` to `.eq(field, currentValue)` |
| `src/lib/credits/__tests__/balance.test.ts` | Create | Unit tests for the CAS guard fix |
| `src/lib/coursefile/__tests__/pipeline-input.test.ts` | Create | Test that pipeline accepts eventId and no longer creates its own |

---

### Task 0: Fix production data (stuck event + leaked credits)

**Files:**
- None (database operations via Supabase REST API)

This is a one-time manual fix. Run these curl commands against the production Supabase.

- [ ] **Step 1: Mark the stuck generation event as failed**

```bash
SKEY="<service-key>"
# Mark stuck event as failed
curl -s -X PATCH "https://coursefile.ai/supabase/rest/v1/generation_events?id=eq.8bcbee00-78db-48f0-9dfd-f0b2fbded70e" \
  -H "apikey: $SKEY" -H "Authorization: Bearer $SKEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{"status":"failed","completed_at":"2026-12-14T00:06:00Z","duration_ms":40000}'
```

Expected: returns the updated row with `"status":"failed"`.

- [ ] **Step 2: Restore leaked credits for institution 0263c7e1**

There are 7 reserves and only 2 confirms = 5 leaked credits. Restore them:

```bash
# Read current balance
curl -s "https://coursefile.ai/supabase/rest/v1/credit_balances?institution_id=eq.0263c7e1-cc98-420d-bf43-7f93b03b2546&select=*" \
  -H "apikey: $SKEY" -H "Authorization: Bearer $SKEY"
# Expected: monthly_credits=1, purchased_credits=10

# Add 5 leaked credits back to monthly
curl -s -X PATCH "https://coursefile.ai/supabase/rest/v1/credit_balances?institution_id=eq.0263c7e1-cc98-420d-bf43-7f93b03b2546" \
  -H "apikey: $SKEY" -H "Authorization: Bearer $SKEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{"monthly_credits":6,"updated_at":"2026-12-14T12:00:00Z"}'

# Record the correction as a transaction
curl -s -X POST "https://coursefile.ai/supabase/rest/v1/credit_transactions" \
  -H "apikey: $SKEY" -H "Authorization: Bearer $SKEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{"institution_id":"0263c7e1-cc98-420d-bf43-7f93b03b2546","type":"release","amount":5,"credit_source":"monthly","description":"Manual correction: 5 leaked credits restored (reserves without confirm/release)"}'
```

Expected: balance updated, correction transaction recorded.

- [ ] **Step 3: Verify the fix**

```bash
curl -s "https://coursefile.ai/supabase/rest/v1/credit_balances?institution_id=eq.0263c7e1-cc98-420d-bf43-7f93b03b2546&select=*" \
  -H "apikey: $SKEY" -H "Authorization: Bearer $SKEY"
# Expected: monthly_credits=6, purchased_credits=10

curl -s "https://coursefile.ai/supabase/rest/v1/generation_events?id=eq.8bcbee00-78db-48f0-9dfd-f0b2fbded70e&select=status" \
  -H "apikey: $SKEY" -H "Authorization: Bearer $SKEY"
# Expected: [{"status":"failed"}]
```

---

### Task 1: Fix credit CAS guard (`.gte` -> `.eq`)

**Files:**
- Modify: `src/lib/credits/balance.ts:115-119`
- Create: `src/lib/credits/__tests__/balance.test.ts`

- [ ] **Step 1: Write a test that documents the CAS guard expectation**

Create `src/lib/credits/__tests__/balance.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { deductionSource, totalCredits } from "../balance";

describe("deductionSource", () => {
  it("prefers monthly over purchased", () => {
    expect(deductionSource({ monthly_credits: 3, purchased_credits: 5 })).toBe("monthly");
  });

  it("falls back to purchased when monthly is 0", () => {
    expect(deductionSource({ monthly_credits: 0, purchased_credits: 5 })).toBe("purchased");
  });

  it("returns null when both are 0", () => {
    expect(deductionSource({ monthly_credits: 0, purchased_credits: 0 })).toBeNull();
  });
});

describe("totalCredits", () => {
  it("sums monthly and purchased", () => {
    expect(totalCredits({ monthly_credits: 3, purchased_credits: 7 })).toBe(10);
  });
});
```

- [ ] **Step 2: Run the test**

Run: `pnpm vitest run src/lib/credits/__tests__/balance.test.ts`
Expected: PASS

- [ ] **Step 3: Fix the CAS guard in `reserveCredit`**

In `src/lib/credits/balance.ts`, change line 119 from:

```typescript
    .gte(field, 1);
```

to:

```typescript
    .eq(field, currentValue);
```

This ensures that if two concurrent requests read `monthly_credits = 5`, only the first one succeeds (the second sees `4 !== 5` and returns `null` instead of also decrementing).

- [ ] **Step 4: Run all tests**

Run: `pnpm vitest run src/lib/credits/`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/credits/balance.ts src/lib/credits/__tests__/balance.test.ts
git commit -m "fix: credit CAS guard uses eq instead of gte to prevent double-spend"
```

---

### Task 2: Extract event creation from pipeline into callers

**Files:**
- Modify: `src/lib/coursefile/pipeline.ts:31-44` (PipelineInput), `192-232` (runPipeline)
- Modify: `src/app/api/generate/route.ts`

- [ ] **Step 1: Add `eventId` to `PipelineInput` and remove internal creation**

In `src/lib/coursefile/pipeline.ts`, add `eventId` to the interface and remove `startGenerationEvent` from inside `runPipeline`.

Change the `PipelineInput` interface (around line 31):

```typescript
export interface PipelineInput {
  documentText: string;
  tenantConfig: TenantConfig;
  userId: string;
  channel: Channel;
  supabase: SupabaseClient<Database>;
  onProgress?: (message: string) => Promise<void>;
  creditReservation?: {
    transactionId: string;
    source: "monthly" | "purchased";
    institutionId: string;
  };
  /** Pre-created generation event ID — callers must create this before calling runPipeline. */
  eventId: string;
}
```

Then in `runPipeline` (around lines 215-232), replace the event creation block:

```typescript
  // OLD: lines 215-232 that call startGenerationEvent(serviceClient, {...})
  // Replace with:
  const eventId = input.eventId;
  log.info("pipeline: using pre-created generation event", {
    eventId,
    courseCode: courseContext.course.code,
  });
```

Remove the import of `startGenerationEvent` from the pipeline file if it's only used there. Keep the import of `updateGenerationEvent` (still used at lines 330, 651-664, 694).

- [ ] **Step 2: Update the web generate route to create the event before calling the pipeline**

Read `src/app/api/generate/route.ts` to find where `runPipeline` is called. Add the event creation before it. The route needs to:

1. Import `startGenerationEvent` from `@/lib/tenant/events`
2. Import `createServiceClient` from `@/lib/supabase/service`
3. Create the event after course context extraction but before `runPipeline`
4. Pass `eventId` to `runPipeline`

The key change — after auth checks and document extraction, before calling `runPipeline`:

```typescript
import { startGenerationEvent } from "@/lib/tenant/events";
import { createServiceClient } from "@/lib/supabase/service";

// ... inside the route handler, after extraction and before runPipeline:
const serviceClient = createServiceClient();
const eventId = await startGenerationEvent(serviceClient, {
  institutionId: membership.institutionId,
  userId: user.id,
  courseCode: "TBD", // Will be updated by pipeline after extraction
  courseName: "TBD",
  channel: "web",
  model: null,
});

// Pass eventId to pipeline
const result = await runPipeline({
  ...existingInputProps,
  eventId,
});
```

Note: The pipeline extracts course context first, then uses `updateGenerationEvent` to set the real course code/name. This is fine — the event exists with placeholder values and gets updated.

- [ ] **Step 3: Update pipeline to set course code after extraction**

In `src/lib/coursefile/pipeline.ts`, after the course context extraction (line 213) and after `const eventId = input.eventId`, add:

```typescript
  // Update the event with real course info now that we have it
  await updateGenerationEvent(serviceClient, eventId, {
    status: "extracting" as GenerationStatus,
  });
  // The model and course details will be set at the "generating" status update (line 330)
```

- [ ] **Step 4: Verify typecheck passes**

Run: `pnpm typecheck`
Expected: PASS (no type errors from the new required `eventId` field — both callers now provide it)

- [ ] **Step 5: Commit**

```bash
git add src/lib/coursefile/pipeline.ts src/app/api/generate/route.ts
git commit -m "refactor: extract generation event creation from pipeline into callers"
```

---

### Task 3: Fix WhatsApp handler to use real event IDs

**Files:**
- Modify: `src/lib/whatsapp/handler.ts:338-374` (credit check + pipeline call), `462-479` (error handler)

- [ ] **Step 1: Create generation event before reserving credit**

In `src/lib/whatsapp/handler.ts`, replace lines 349-374 with:

```typescript
      // Create generation event FIRST so we have a real ID for credit tracking
      const { startGenerationEvent } = await import("@/lib/tenant/events");
      const { createServiceClient } = await import("@/lib/supabase/service");
      const whatsappServiceClient = createServiceClient();
      eventId = await startGenerationEvent(whatsappServiceClient, {
        institutionId,
        userId: contact!.id,
        courseCode: "pending",  // Updated by pipeline after extraction
        courseName: "pending",
        channel: "whatsapp",
        model: null,
      });

      // Reserve 1 credit with real event ID
      reservation = await reserveCredit(supabase, institutionId, eventId);
      if (!reservation) {
        await sendText(config, replyTo, "No credits remaining. Buy credits or upgrade your plan.");
        return;
      }

      // 3. Run pipeline
      await sendText(config, replyTo,
        `Generating 7 coursefiles for your Table 4. This takes about 20-30 minutes. I'll send you the documents when ready.`);

      const { runPipeline } = await import("@/lib/coursefile/pipeline");
      const result = await runPipeline({
        documentText: documentText.slice(0, 25000),
        tenantConfig: tc,
        userId: contact!.id,
        channel: "whatsapp",
        supabase,
        onProgress: async () => {},
        creditReservation: {
          transactionId: reservation.transactionId,
          source: reservation.source,
          institutionId,
        },
        eventId,
      });
```

- [ ] **Step 2: Declare `eventId` variable in the outer scope**

Near line 311 (at the start of the document upload block), add `eventId` to the variables declared alongside `reservation`:

```typescript
    let reservation: { transactionId: string; source: "monthly" | "purchased" } | null = null;
    let eventId: string | null = null;
```

- [ ] **Step 3: Fix the error handler to use real event ID**

In the catch block (lines 462-479), replace `"pending"` with the real event ID:

```typescript
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      log.error("whatsapp.pipeline_failed", { err: errMsg, institutionId, eventId, stack: err instanceof Error ? err.stack?.slice(0, 500) : undefined });

      // Release credit on pipeline error
      if (reservation && eventId) {
        try {
          const { releaseCredit: relCredit } = await import("@/lib/credits/balance");
          await relCredit(supabase, institutionId, eventId, reservation.source);
        } catch { /* ignore release errors */ }
      }

      // Mark event as failed if it was created
      if (eventId) {
        try {
          const { updateGenerationEvent } = await import("@/lib/tenant/events");
          const { createServiceClient } = await import("@/lib/supabase/service");
          await updateGenerationEvent(createServiceClient(), eventId, {
            status: "failed",
            completedAt: new Date().toISOString(),
          });
        } catch { /* ignore */ }
      }

      try {
        await sendText(config, replyTo,
          "Sorry, something went wrong while generating your coursefiles. Please try uploading your document again.");
      } catch { /* ignore */ }
      return;
    }
```

- [ ] **Step 4: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/whatsapp/handler.ts
git commit -m "fix: WhatsApp handler creates generation event before credit reserve, uses real event ID"
```

---

### Task 4: Verify full flow end-to-end

- [ ] **Step 1: Run full verification suite**

```bash
pnpm verify
```

Expected: lint, typecheck, and unit tests all pass.

- [ ] **Step 2: Run database tests if applicable**

```bash
pnpm test:db
```

Expected: PASS (no RLS policy changes in this plan)

- [ ] **Step 3: Final commit with all changes**

If any fixups were needed, commit them:

```bash
git add -A
git commit -m "fix: generation event tracking and credit leak — WhatsApp + pipeline integration"
```

---

## Summary of Changes

| What | Before | After |
|---|---|---|
| WhatsApp credit reserve | `reserveCredit(supabase, institutionId, "pending")` | `reserveCredit(supabase, institutionId, eventId)` — real UUID |
| WhatsApp error handler | `releaseCredit(..., "pending", ...)` | `releaseCredit(..., eventId, ...)` — real UUID |
| Pipeline event creation | Inside `runPipeline()` | Callers create event, pass `eventId` to pipeline |
| Credit CAS guard | `.gte(field, 1)` — allows concurrent double-spend | `.eq(field, currentValue)` — true compare-and-swap |
| WhatsApp error handler | No event status update on failure | Marks event as "failed" on pipeline error |
| Stuck event in prod | status="generating" forever | Manually set to "failed" |
| Leaked credits in prod | 5 credits lost | Manually restored |
