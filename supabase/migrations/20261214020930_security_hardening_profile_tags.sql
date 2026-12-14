-- Admin-only profile tag management for the legacy chat slash command.
CREATE OR REPLACE FUNCTION public.set_profile_tag(p_target_username text, p_tag text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE caller_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT role INTO caller_role FROM public.profiles WHERE id = auth.uid();
  IF caller_role <> 'admin' THEN
    RAISE EXCEPTION 'admin access required' USING ERRCODE = '42501';
  END IF;
  IF length(COALESCE(p_tag,'')) > 40 THEN
    RAISE EXCEPTION 'tag must be 40 characters or fewer' USING ERRCODE = '22023';
  END IF;
  UPDATE public.profiles
  SET tag = NULLIF(btrim(p_tag),''),
      updated_at = pg_catalog.now()
  WHERE lower(username) = lower(btrim(p_target_username));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user not found' USING ERRCODE = 'P0002';
  END IF;
  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.set_profile_tag(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_profile_tag(text, text) TO authenticated;
