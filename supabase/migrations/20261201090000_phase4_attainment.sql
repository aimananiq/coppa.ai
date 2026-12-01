-- Phase 4: course offerings and aggregate CLO attainment results.
-- Privacy: only per-CLO aggregates are stored (count, sum, score histogram). Student identifiers and
-- individual scores are processed in memory during import and never persisted.

create table public.course_offerings (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  course_id uuid not null,
  session_label text not null check (session_label ~ '^[A-Za-z0-9 /._-]{2,40}$'),
  students integer not null default 0 check (students >= 0),
  source_file text,
  imported_by uuid references auth.users (id),
  imported_at timestamptz not null default now(),
  unique (id, institution_id),
  unique (course_id, session_label),
  foreign key (course_id, institution_id) references public.courses (id, institution_id) on delete cascade
);

create table public.clo_results (
  offering_id uuid not null,
  clo_id uuid not null,
  institution_id uuid not null references public.institutions (id) on delete cascade,
  assessed integer not null check (assessed >= 0),
  score_sum numeric(12, 2) not null check (score_sum >= 0),
  -- histogram[i] = students whose rounded score is i-1 (Postgres arrays are 1-based), i = 1..101
  histogram integer[] not null check (array_length(histogram, 1) = 101),
  primary key (offering_id, clo_id),
  foreign key (offering_id, institution_id) references public.course_offerings (id, institution_id) on delete cascade,
  foreign key (clo_id, institution_id) references public.course_outcomes (id, institution_id) on delete cascade
);

alter table public.course_offerings enable row level security;
alter table public.clo_results enable row level security;

create policy course_offerings_select on public.course_offerings for select to authenticated
  using (public.is_member(institution_id));
create policy course_offerings_delete on public.course_offerings for delete to authenticated
  using (public.has_role(institution_id, array['owner','admin','qa_officer','programme_leader']::public.app_role[]));
create policy clo_results_select on public.clo_results for select to authenticated
  using (public.is_member(institution_id));

-- Import is atomic and validated in one place. SECURITY INVOKER: RLS applies to reads; writes are
-- authorised here (lecturers and above) and tenant-scoped by composite FKs.
create or replace function public.import_attainment(
  p_course uuid,
  p_session text,
  p_students integer,
  p_source_file text,
  p_results jsonb
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  c public.courses%rowtype;
  offering uuid;
  r jsonb;
  hist integer[];
begin
  select * into c from public.courses where id = p_course;
  if not found or not public.has_role(c.institution_id, array['owner','admin','qa_officer','programme_leader','lecturer']::public.app_role[]) then
    raise exception 'course not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) = 0 then
    raise exception 'no results to import' using errcode = '22023';
  end if;

  -- Re-importing a session replaces its results.
  delete from public.course_offerings where course_id = c.id and session_label = p_session;
  insert into public.course_offerings (institution_id, course_id, session_label, students, source_file, imported_by)
  values (c.institution_id, c.id, p_session, p_students, left(p_source_file, 255), auth.uid())
  returning id into offering;

  for r in select * from jsonb_array_elements(p_results) loop
    if not exists (select 1 from public.course_outcomes o where o.id = (r ->> 'clo_id')::uuid and o.course_id = c.id) then
      raise exception 'result references a CLO outside this course' using errcode = '22023';
    end if;
    select array_agg(v::integer order by ord) into hist
    from jsonb_array_elements_text(r -> 'histogram') with ordinality as t(v, ord);
    if coalesce(array_length(hist, 1), 0) <> 101 or (select sum(x) from unnest(hist) x) <> (r ->> 'assessed')::integer
       or exists (select 1 from unnest(hist) x where x < 0) then
      raise exception 'inconsistent histogram' using errcode = '22023';
    end if;
    insert into public.clo_results (offering_id, clo_id, institution_id, assessed, score_sum, histogram)
    values (offering, (r ->> 'clo_id')::uuid, c.institution_id, (r ->> 'assessed')::integer, (r ->> 'score_sum')::numeric, hist);
  end loop;
  return offering;
end;
$$;
revoke all on function public.import_attainment(uuid, text, integer, text, jsonb) from public;
grant execute on function public.import_attainment(uuid, text, integer, text, jsonb) to authenticated;
