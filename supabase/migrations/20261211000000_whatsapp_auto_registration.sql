-- WhatsApp auto-registration: onboarding state + claim tokens

-- 1. Add onboarding_complete to tenant_config (default true so existing rows unaffected)
ALTER TABLE public.tenant_config
  ADD COLUMN IF NOT EXISTS onboarding_complete boolean NOT NULL DEFAULT true;

-- 1b. Allow NULL created_by on institutions for WhatsApp auto-created rows (no auth.users row yet)
ALTER TABLE public.institutions ALTER COLUMN created_by DROP NOT NULL;

-- 2. Claim tokens for linking WhatsApp-created institutions to web accounts
CREATE TABLE IF NOT EXISTS public.whatsapp_claim_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
  phone text NOT NULL,
  token text NOT NULL UNIQUE,
  claimed_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_claim_tokens_token ON public.whatsapp_claim_tokens(token);
CREATE INDEX IF NOT EXISTS idx_claim_tokens_phone ON public.whatsapp_claim_tokens(phone);

ALTER TABLE public.whatsapp_claim_tokens ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read tokens (claim page uses service-role anyway)
CREATE POLICY claim_tokens_select ON public.whatsapp_claim_tokens
  FOR SELECT TO authenticated USING (true);
