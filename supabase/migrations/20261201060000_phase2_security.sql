-- Phase 2 security review fixes (docs/SECURITY.md § Review log, P2-F1, P2-F3).

-- P2-F1: document_versions.template_id had no tenant check (existence oracle; blocked victim's draft deletion).
create trigger document_versions_template_check before insert or update of template_id on public.document_versions
  for each row execute function public.check_document_template();

alter table public.document_versions drop constraint document_versions_template_id_fkey;
alter table public.document_versions add constraint document_versions_template_id_fkey
  foreign key (template_id) references public.templates (id) on delete set null;

-- P2-F3: minimal structural validation in the database and clean inserts.
alter table public.templates add constraint templates_definition_shape
  check (jsonb_typeof(definition) = 'object' and jsonb_typeof(definition -> 'sections') = 'array'
         and jsonb_array_length(definition -> 'sections') between 1 and 40);

drop policy templates_insert on public.templates;
create policy templates_insert on public.templates for insert to authenticated
  with check (
    institution_id is not null
    and status = 'draft_unverified'
    and verified_by is null
    and verified_at is null
    and retired_at is null
    and created_by = auth.uid()
    and public.has_role(institution_id, array['owner','admin','qa_officer']::public.app_role[])
  );
