-- Add client_ip column to record the uploader's source IP address
ALTER TABLE public.christmas_polaroids
  ADD COLUMN IF NOT EXISTS client_ip text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_christmas_polaroids_client_ip
  ON public.christmas_polaroids (client_ip);
