-- BYO-key security review fixes (docs/SECURITY.md § Review log, AI-M1, AI-M2).

-- AI-M1: ciphertext is never readable by members. Owners/admins keep SELECT only because
-- INSERT … ON CONFLICT DO UPDATE (upsert) requires it; the server reads it for chat requests
-- with the service role after verifying membership (src/lib/ai/config.server.ts).
drop policy ai_secrets_select on public.institution_ai_secrets;
create policy ai_secrets_select on public.institution_ai_secrets for select to authenticated
  using (public.has_role(institution_id, array['owner','admin']::public.app_role[]));

-- AI-M2: owners/admins may restrict per-chat model choice to the default model (cost control).
alter table public.institution_ai_settings add column member_model_choice boolean not null default true;
