-- Let authenticated mail clients subscribe to only their hashed mailbox rows.
-- The function reveals only the existing owner hash, never the plaintext address.

CREATE OR REPLACE FUNCTION public.get_my_mail_realtime_filter()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, mail_internal
AS $function$
    SELECT mail_internal._mail_hash(p.mail_address)
    FROM public.profiles AS p
    WHERE p.id = auth.uid()
    LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.get_my_mail_realtime_filter() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_mail_realtime_filter() TO authenticated;
