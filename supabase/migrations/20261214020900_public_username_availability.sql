-- Minimal anonymous username availability check.
-- It exposes one boolean, never profile IDs or email addresses.
CREATE OR REPLACE FUNCTION public.username_available(p_username text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT CASE
    WHEN p_username IS NULL
      OR length(btrim(p_username)) < 3
      OR length(btrim(p_username)) > 32
      OR btrim(p_username) !~ '^[a-zA-Z0-9_]+$'
    THEN false
    ELSE NOT EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE lower(p.username) = lower(btrim(p_username))
    )
  END;
$function$;
REVOKE ALL ON FUNCTION public.username_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.username_available(text) TO anon, authenticated;
