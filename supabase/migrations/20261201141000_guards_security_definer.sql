-- Guard triggers call user_gone(), which is no longer executable by clients (P6-L2).
-- Run them as the owner; they only read auth.uid() / request settings, which are unaffected.
alter function public.guard_document_workflow() security definer;
alter function public.guard_ruleset_update() security definer;
alter function public.guard_template_update() security definer;
