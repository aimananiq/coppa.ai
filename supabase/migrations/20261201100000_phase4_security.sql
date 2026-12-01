-- Phase 4 security review fixes (docs/SECURITY.md § Review log, P4-F2, P4-F3, low).

-- P4-F3: aggregates must be internally consistent and plausible.
alter table public.clo_results add constraint clo_results_sum_bounds
  check (score_sum <> 'NaN'::numeric and score_sum >= 0 and score_sum <= 100 * assessed);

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
  existing public.course_offerings%rowtype;
  offering uuid;
  r jsonb;
  hist integer[];
  assessed bigint;
  total numeric;
  weighted numeric;
begin
  select * into c from public.courses where id = p_course;
  if not found or not public.has_role(c.institution_id, array['owner','admin','qa_officer','programme_leader','lecturer']::public.app_role[]) then
    raise exception 'course not found' using errcode = 'P0002';
  end if;
  if p_students is null or p_students < 1 or p_students > 5000 then
    raise exception 'invalid student count' using errcode = '22023';
  end if;
  if jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) = 0 or jsonb_array_length(p_results) > 200 then
    raise exception 'no results to import' using errcode = '22023';
  end if;

  -- P4-F2: replacing an existing session needs reviewer-level roles or being its original importer.
  select * into existing from public.course_offerings where course_id = c.id and session_label = p_session for update;
  if found and existing.imported_by is distinct from auth.uid()
     and not public.has_role(c.institution_id, array['owner','admin','qa_officer','programme_leader']::public.app_role[]) then
    raise exception 'Results for this session were imported by someone else. Ask a programme leader or QA officer to replace them.'
      using errcode = '42501';
  end if;
  if found then
    delete from public.course_offerings where id = existing.id;
  end if;

  -- Low: no original file name is stored (it may contain personal data).
  insert into public.course_offerings (institution_id, course_id, session_label, students, source_file, imported_by)
  values (c.institution_id, c.id, p_session, p_students, null, auth.uid())
  returning id into offering;

  for r in select * from jsonb_array_elements(p_results) loop
    if jsonb_typeof(r) <> 'object' or jsonb_typeof(r -> 'histogram') <> 'array' or jsonb_array_length(r -> 'histogram') <> 101
       or jsonb_typeof(r -> 'assessed') <> 'number' or jsonb_typeof(r -> 'score_sum') <> 'number' then
      raise exception 'malformed result' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_array_elements(r -> 'histogram') e
      where jsonb_typeof(e) <> 'number' or (e::text)::numeric <> floor((e::text)::numeric) or (e::text)::numeric < 0 or (e::text)::numeric > 5000
    ) then
      raise exception 'invalid histogram value' using errcode = '22023';
    end if;
    if not exists (select 1 from public.course_outcomes o where o.id = (r ->> 'clo_id')::uuid and o.course_id = c.id) then
      raise exception 'result references a CLO outside this course' using errcode = '22023';
    end if;
    select array_agg((v)::integer order by ord) into hist from jsonb_array_elements_text(r -> 'histogram') with ordinality as t(v, ord);
    select coalesce(sum(x), 0), coalesce(sum(x::numeric * (i - 1)), 0) into assessed, weighted
      from unnest(hist) with ordinality as u(x, i);
    if (r ->> 'assessed')::numeric <> assessed then
      raise exception 'inconsistent histogram' using errcode = '22023';
    end if;
    if assessed > p_students then
      raise exception 'more students assessed than in the session' using errcode = '22023';
    end if;
    total := (r ->> 'score_sum')::numeric;
    -- Each score was rounded to a whole percent, so the true sum is within ±0.5 per student of the weighted histogram.
    if total = 'NaN'::numeric or abs(total - weighted) > 0.5 * assessed + 0.0001 then
      raise exception 'score total does not match the score distribution' using errcode = '22023';
    end if;
    insert into public.clo_results (offering_id, clo_id, institution_id, assessed, score_sum, histogram)
    values (offering, (r ->> 'clo_id')::uuid, c.institution_id, assessed, total, hist);
  end loop;

  -- P4-F2: audit inside the function so direct RPC calls are recorded too.
  insert into public.audit_logs (institution_id, actor_id, action, entity_type, entity_id, details)
  values (c.institution_id, auth.uid(), case when existing.id is null then 'attainment.import' else 'attainment.replace' end,
          'course_offering', offering::text,
          jsonb_build_object('course', c.code, 'session', p_session, 'students', p_students, 'replaced', existing.id));
  return offering;
end;
$$;

comment on function public.import_attainment(uuid, text, integer, text, jsonb) is
  'SECURITY DEFINER: lecturer+ of the course''s institution may import; replacing an existing session requires the original importer or programme leader/QA/admin/owner. Validates CLOs, histogram integers, sum/distribution consistency and student counts; writes its own audit row. Stores no file name or student data.';

-- Existing rows from before this migration may hold a file name; remove it.
update public.course_offerings set source_file = null where source_file is not null;
