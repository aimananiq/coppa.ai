# Database — COPPA.ai

Supabase Postgres 17 · extensions: `pgcrypto`, `vector` (schema `extensions`) · migration:
`supabase/migrations/20261201000000_foundation.sql` · tests: `supabase/tests/database/rls.test.sql`.

Local ports are shifted to **553xx** (API 55321, DB 55322, Studio 55323, Mailpit 55324) to avoid clashing
with other local Supabase projects.

## Enums
`app_role` (owner, admin, qa_officer, programme_leader, lecturer, viewer) · `record_status` (draft, in_review,
approved, archived) · `ruleset_status` (draft_unverified, verified, retired) · `message_role` · `job_status`.

## Tables
| Table | Purpose | Key constraints |
|---|---|---|
| institutions | Tenant | `slug` unique, kebab-case |
| profiles | 1:1 with auth.users (trigger `on_auth_user_created`) | |
| memberships | user ↔ institution + role | unique (institution_id, user_id) |
| programmes / programme_outcomes | Programme & PLOs | unique codes per parent |
| courses / course_outcomes | Course & CLOs | unique codes per parent; credits > 0 |
| clo_plo_mappings | CLO ↔ PLO | PK (clo_id, plo_id) |
| academic_rulesets | Versioned rules; `institution_id NULL` = global | unique nulls not distinct (institution, key, version); `verified ⇔ verified_at` |
| templates | Versioned document templates | unique nulls not distinct (institution, doc_type, version) |
| documents | Document head | `current_version` |
| document_versions | Immutable content snapshots (Tiptap JSON) | unique (document_id, version); insert-only |
| conversations / messages | Agent chats (private per user) | `agent_id` check-constrained to the 7 agents |
| knowledge_chunks | RAG chunks, `vector(1024)` + HNSW cosine index | unique (institution, source_path, chunk_index) |
| jobs | Background job tracking | |
| audit_logs | Append-only audit trail | identity PK |

## Functions
| Function | Security | Purpose |
|---|---|---|
| `is_member(uuid)` | definer, `search_path=''` | RLS helper |
| `has_role(uuid, app_role[])` | definer | RLS helper |
| `create_institution(name, slug)` | definer | Atomically create institution + owner membership |
| `handle_new_user()` | definer trigger | Create profile |
| `touch_updated_at()` | trigger | Maintain `updated_at` |

## RLS summary
| Table | Select | Insert/Update/Delete |
|---|---|---|
| institutions | members | update: owner/admin; insert only via `create_institution` |
| memberships | members | owner (any role); admin (non-owner roles) |
| profiles | self + co-members | update self |
| programmes, courses, outcomes, mappings | members | owner/admin/programme_leader |
| rulesets, templates | global rows: all authenticated; institution rows: members | owner/admin/qa_officer (institution rows only) |
| documents | members | insert: lecturer+ as self; update: author (lecturer+) or programme_leader+; delete: owner/admin |
| document_versions | members | insert only (lecturer+, as self, document in same institution) |
| conversations, messages | owner user only | owner user only |
| knowledge_chunks | members | owner/admin/qa_officer |
| jobs | members | insert as self |
| audit_logs | owner/admin/qa_officer | insert as self (member); no update/delete |
| storage `documents` bucket | members (first path segment) | lecturer+ |

## Verified by tests (16 pgTAP assertions)
Profile trigger · institution creation & owner role · single-tenant visibility · cross-tenant document insert
denied · self-join to another institution denied · cross-tenant read denied (documents, profiles) · viewer
read-only · audit log hidden from viewers · conversations private within an institution · ruleset
verification constraint.

## Workflow
1. New migration file `supabase/migrations/<timestamp>_<name>.sql` (never edit applied ones).
2. `pnpm db:reset` (local only) → `pnpm db:types` → add pgTAP tests → `pnpm test:db`.
