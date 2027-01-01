-- Private storage for 360 Mail attachments.
-- Keep the legacy public bucket intact so existing messages and scheduled rows remain readable.

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('mail-attachments-private', 'mail-attachments-private', false, 26214400)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 26214400;

DROP POLICY IF EXISTS "360mail private attachment owner read" ON storage.objects;
CREATE POLICY "360mail private attachment owner read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'mail-attachments-private'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Scheduled delivery uses an Edge Function called by pg_cron. Keep the shared
-- secret in Vault rather than in repository code, SQL cron text, or function source.
CREATE OR REPLACE FUNCTION public.get_dispatch_cron_secret()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, vault
AS $function$
    SELECT decrypted_secret
    FROM vault.decrypted_secrets
    WHERE name = '360mail_dispatch_cron_secret'
    LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.get_dispatch_cron_secret() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_dispatch_cron_secret() TO service_role, postgres;
