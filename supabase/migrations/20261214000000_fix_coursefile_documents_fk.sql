-- Fix FK: coursefile_documents.generation_id should reference generation_events, not coursefile_generations
alter table public.coursefile_documents
  drop constraint if exists coursefile_documents_generation_id_fkey;

alter table public.coursefile_documents
  add constraint coursefile_documents_generation_id_fkey
  foreign key (generation_id) references public.generation_events (id) on delete cascade;
