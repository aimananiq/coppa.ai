-- AI-L5: bound the stored model list per provider (the server also caps listings at 1000).
alter table public.institution_ai_providers add constraint institution_ai_providers_models_size
  check (jsonb_array_length(models) <= 1000);
