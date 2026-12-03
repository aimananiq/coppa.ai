CREATE TABLE IF NOT EXISTS public.generated_files (
  id text PRIMARY KEY,
  institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  content_type text NOT NULL,
  data text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.generated_files ENABLE ROW LEVEL SECURITY;
