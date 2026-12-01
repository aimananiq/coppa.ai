-- Atomic replacement of a course's CLO–PLO matrix. SECURITY INVOKER: RLS applies to the caller.
create or replace function public.replace_course_mappings(p_course uuid, p_pairs jsonb)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  inst uuid;
  prog uuid;
  inserted integer;
begin
  select institution_id, programme_id into inst, prog from public.courses where id = p_course;
  if inst is null then
    raise exception 'course not found' using errcode = 'P0002';
  end if;
  if prog is null then
    raise exception 'Assign the course to a programme before mapping outcomes.' using errcode = 'P0001';
  end if;

  delete from public.clo_plo_mappings m
  using public.course_outcomes c
  where m.clo_id = c.id and c.course_id = p_course;

  insert into public.clo_plo_mappings (institution_id, clo_id, plo_id)
  select inst, (pair ->> 'clo')::uuid, (pair ->> 'plo')::uuid
  from jsonb_array_elements(coalesce(p_pairs, '[]'::jsonb)) as pair
  where exists (select 1 from public.course_outcomes c where c.id = (pair ->> 'clo')::uuid and c.course_id = p_course)
    and exists (select 1 from public.programme_outcomes p where p.id = (pair ->> 'plo')::uuid and p.programme_id = prog)
  on conflict do nothing;
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;
revoke all on function public.replace_course_mappings(uuid, jsonb) from public;
grant execute on function public.replace_course_mappings(uuid, jsonb) to authenticated;
