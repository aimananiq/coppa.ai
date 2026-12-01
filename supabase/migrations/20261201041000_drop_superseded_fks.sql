-- The tenant-scoped composite FKs (20261201040000) supersede these single-column FKs.
-- Keeping both makes PostgREST embeds ambiguous, so drop the old ones.
alter table public.programme_outcomes drop constraint programme_outcomes_programme_id_fkey;
alter table public.courses drop constraint courses_programme_id_fkey;
alter table public.course_outcomes drop constraint course_outcomes_course_id_fkey;
alter table public.clo_plo_mappings drop constraint clo_plo_mappings_clo_id_fkey;
alter table public.clo_plo_mappings drop constraint clo_plo_mappings_plo_id_fkey;
alter table public.documents drop constraint documents_course_id_fkey;
alter table public.document_versions drop constraint document_versions_document_id_fkey;
alter table public.messages drop constraint messages_conversation_id_fkey;
