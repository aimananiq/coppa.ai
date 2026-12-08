# Finding: Self-Hosted Supabase + Reverse Proxy + Google OAuth PKCE

**Date:** 2026-12-08
**Time spent:** ~6 hours
**Status:** Resolved

## The Problem

Google OAuth sign-in failed when self-hosted Supabase is accessed through a Next.js reverse proxy (`coursefile.ai/supabase/*` → internal Kong URL).

## Root Cause

`@supabase/supabase-js` generates cookie names from the Supabase URL hostname:

```javascript
// @supabase/supabase-js line 688
const defaultStorageKey = `sb-${baseUrl.hostname.split(".")[0]}-auth-token`;
```

**Browser** (using `NEXT_PUBLIC_SUPABASE_URL=https://coursefile.ai/supabase`):
→ hostname = `coursefile` → cookie = `sb-coursefile-auth-token`

**Server** (using `SUPABASE_INTERNAL_URL=http://supabasekong-xxx.sslip.io`):
→ hostname = `supabasekong-xxx` → cookie = `sb-supabasekong-xxx-auth-token`

**Result:** Browser sets PKCE verifier + session tokens under `sb-coursefile-*` cookies. Server looks for `sb-supabasekong-xxx-*` cookies. Never finds them. Auth fails silently.

## Issues Encountered (in order)

| # | Issue | Cause | Fix |
|---|-------|-------|-----|
| 1 | Redirect to `0.0.0.0:3000` | GoTrue `GOTRUE_SITE_URL` not set, defaults to container's internal address | Hardcode `GOTRUE_SITE_URL=https://coursefile.ai` in docker compose |
| 2 | Coolify env vars not taking effect | Coolify "restart" doesn't recreate containers — env vars don't reload | Use stop + start (not restart) to recreate containers |
| 3 | `redirect_uri_mismatch` from Google | Google Console didn't have the proxy callback URL | Add `https://coursefile.ai/supabase/auth/v1/callback` to Google Console |
| 4 | `400 Request header or cookie too large` | Proxy forwarded ALL browser cookies to Kong | Strip cookies from proxy, only forward apikey header |
| 5 | `0.0.0.0:3000` in auth callback redirect | `new URL(request.url).origin` = `0.0.0.0:3000` inside Docker | Use `x-forwarded-host` or `NEXT_PUBLIC_APP_URL` for redirects |
| 6 | GoTrue uses hash tokens, not PKCE codes | Initially assumed GoTrue uses implicit flow (#access_token) | Discovered GoTrue v2.197 uses PKCE (?code=) — both handled |
| 7 | `PKCE code verifier not found` | Proxy middleware `getUser()` cleared verifier cookie | Skip proxy session refresh on `/auth/callback` path |
| 8 | Exchange succeeds but session not persisted | Callback used `cookies()` API which silently fails in route handlers | Set cookies on `response.cookies.set()` instead |
| 9 | Session cookie set but proxy can't read it | **storageKey mismatch** — different cookie names on browser vs server | Override `storageKey` in proxy.ts, server.ts, and callback route |
| 10 | GoTrue ignores `redirect_to` parameter | `GOTRUE_URI_ALLOW_LIST` empty — GoTrue rejects unlisted redirect URLs | Hardcode allow list in docker compose |

## The Fix (3 files changed)

### 1. `src/app/auth/callback/route.ts`
```typescript
const browserStorageKey = `sb-${new URL(NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
const supabase = createServerClient(SUPABASE_INTERNAL_URL, key, {
  auth: { storageKey: browserStorageKey }, // ← matches browser's cookie name
  cookies: { /* set on response object, not cookies() API */ },
});
```

### 2. `src/lib/supabase/proxy.ts`
```typescript
const browserStorageKey = `sb-${new URL(NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
const supabase = createServerClient(url, key, {
  auth: { storageKey: browserStorageKey }, // ← finds browser's session cookie
});
// Also: skip session refresh on /auth/callback path
```

### 3. `src/lib/supabase/server.ts`
```typescript
const storageKey = `sb-${new URL(NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
return createServerClient(supabaseServerUrl(), key, {
  auth: { storageKey }, // ← consistent across all server clients
});
```

### Docker Compose (GoTrue config)
```yaml
- 'GOTRUE_SITE_URL=https://coursefile.ai'
- 'API_EXTERNAL_URL=https://coursefile.ai/supabase/auth/v1'
- 'GOTRUE_URI_ALLOW_LIST=https://coursefile.ai/**,https://coursefile.azizanos.io/**'
```

## Why This Wasn't In The Plan

The v2 design spec assumed `NEXT_PUBLIC_SUPABASE_URL` would point directly to Kong (like v1) or to `api.coursefile.ai`. The reverse proxy approach (`/supabase/*`) was added later to hide infrastructure URLs for security/scalability.

The plan didn't anticipate:
1. **storageKey derivation from hostname** — an internal implementation detail of `@supabase/supabase-js` that's not documented
2. **Coolify's container lifecycle** — restart ≠ recreate; env vars don't reload
3. **Multiple server clients** needing the same fix — proxy.ts, server.ts, and callback all create independent Supabase clients

## Recommendations

1. **For future self-hosted Supabase with proxy setups:** Always override `storageKey` in ALL server-side Supabase clients to match the browser's cookie name
2. **For Coolify deployments:** Use stop + start, not restart, when changing env vars on services
3. **For the infrastructure plan (Sub-project D):** When migrating hosting, `NEXT_PUBLIC_SUPABASE_URL` hostname must stay the same OR all `storageKey` overrides must be updated. The proxy approach is hosting-portable as long as the domain doesn't change.
