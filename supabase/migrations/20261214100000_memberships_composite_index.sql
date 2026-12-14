-- Composite index to speed up RLS membership lookups.
-- Every RLS policy checks (user_id = auth.uid()) with a filter on institution_id.
-- This index covers both the is_member() helper and inline subqueries.
create index if not exists idx_memberships_user_institution
  on public.memberships (user_id, institution_id);
