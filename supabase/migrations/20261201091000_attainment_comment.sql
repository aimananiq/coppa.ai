comment on function public.import_attainment(uuid, text, integer, text, jsonb) is
  'SECURITY DEFINER: authorises lecturer+ of the course''s institution, validates every CLO and histogram, and replaces the session''s results atomically. Re-import by a lecturer therefore replaces earlier results for that session (audited).';
