-- Create christmas_polaroids table for per-user persistent Polaroid storage
CREATE TABLE IF NOT EXISTS public.christmas_polaroids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  owner_token_hash text NOT NULL,
  storage_key text NOT NULL,
  note text NOT NULL DEFAULT '',
  note_color text NOT NULL DEFAULT 'gold',
  file_size integer NOT NULL DEFAULT 0,
  mime_type text NOT NULL DEFAULT 'image/jpeg',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_christmas_polaroids_owner_created
  ON public.christmas_polaroids (owner_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_christmas_polaroids_created_desc
  ON public.christmas_polaroids (created_at DESC);

-- Enable RLS with no public policies: only service_role (polaroid-api cloud function) can access
ALTER TABLE public.christmas_polaroids ENABLE ROW LEVEL SECURITY;

-- Create private PG Storage bucket for Polaroid images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'christmas-polaroids',
  'christmas-polaroids',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;
