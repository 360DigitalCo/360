-- Add a lease timestamp so scheduled messages left in processing can be recovered safely.

ALTER TABLE public.inbox
    ADD COLUMN IF NOT EXISTS processing_started_at timestamptz;

CREATE INDEX IF NOT EXISTS inbox_processing_started_idx
    ON public.inbox (processing_started_at)
    WHERE status = 'processing';

UPDATE public.inbox
SET processing_started_at = now() - interval '16 minutes'
WHERE status = 'processing'
  AND processing_started_at IS NULL;
