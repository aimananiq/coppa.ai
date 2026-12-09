-- Add 'ariaseta' to the allowed AI provider values
alter table public.institution_ai_providers
  drop constraint if exists institution_ai_providers_provider_check;
alter table public.institution_ai_providers
  add constraint institution_ai_providers_provider_check
  check (provider in ('anthropic','openai','google','openrouter','mistral','groq','deepseek','xai','ariaseta'));

alter table public.institution_ai_secrets
  drop constraint if exists institution_ai_secrets_provider_check;
alter table public.institution_ai_secrets
  add constraint institution_ai_secrets_provider_check
  check (provider in ('anthropic','openai','google','openrouter','mistral','groq','deepseek','xai','ariaseta'));
