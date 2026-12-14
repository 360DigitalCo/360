-- Phase 3: prepare safe public profile discovery and trusted profile mutations.
-- This migration is additive. It does not yet narrow profiles table RLS or grants.
-- Apply the accompanying frontend changes and smoke tests before Phase 4 removes
-- broad client SELECT/UPDATE privileges from public.profiles.

-- Public profile reads are explicit, read-only, and exclude deleted/private profiles.
ALTER VIEW public.profiles_public RESET (security_invoker);
CREATE OR REPLACE VIEW public.profiles_public AS
SELECT
  p.id,
  p.username,
  p.display_name,
  p.avatar_url,
  p.avatar_style,
  p.avatar_seed,
  p.tag,
  p.role,
  p.game_activity,
  p.current_activity,
  p.is_bot,
  p.created_at,
  p.bio,
  p.website_url,
  p.website,
  p.location_label
FROM public.profiles AS p
WHERE COALESCE(p.profile_public, true)
  AND NOT COALESCE(p.account_deleted, false);
ALTER VIEW public.profiles_public SET (security_barrier = true);
REVOKE ALL PRIVILEGES ON public.profiles_public FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profiles_public TO anon, authenticated;

-- Search public profiles by username substring or an exact email address.
-- Email is used only as a search key and is never returned to the browser.
CREATE OR REPLACE FUNCTION public.search_public_profiles(
  p_query text,
  p_limit integer DEFAULT 8
)
RETURNS TABLE (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  role text,
  is_bot boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  q text := btrim(COALESCE(p_query, ''));
  lim integer := LEAST(GREATEST(COALESCE(p_limit, 8), 1), 10);
  pattern text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF length(q) < 2 OR length(q) > 120 THEN
    RETURN;
  END IF;

  pattern := '%' ||
    replace(replace(replace(q, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') ||
    '%';

  IF position('@' IN q) > 0 THEN
    RETURN QUERY
      SELECT p.id, p.username, p.display_name, p.avatar_url, p.role, p.is_bot
      FROM public.profiles AS p
      WHERE COALESCE(p.profile_public, true)
        AND NOT COALESCE(p.account_deleted, false)
        AND lower(COALESCE(p.email, '')) = lower(q)
      ORDER BY p.username
      LIMIT lim;
  ELSE
    RETURN QUERY
      SELECT p.id, p.username, p.display_name, p.avatar_url, p.role, p.is_bot
      FROM public.profiles AS p
      WHERE COALESCE(p.profile_public, true)
        AND NOT COALESCE(p.account_deleted, false)
        AND p.username ILIKE pattern ESCAPE E'\\'
      ORDER BY (lower(p.username) = lower(q)) DESC, p.username
      LIMIT lim;
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.search_public_profiles(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_public_profiles(text, integer) TO authenticated;

-- Validate the chat age quiz in PostgreSQL and only then set age_verified.
CREATE OR REPLACE FUNCTION public.verify_my_age(
  p_birthdate date,
  p_year_answer integer,
  p_age_answer integer,
  p_month_answer text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  expected_year integer;
  expected_age integer;
  expected_month text;
  answer_month text := lower(btrim(COALESCE(p_month_answer, '')));
  score integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_birthdate IS NULL OR p_birthdate > current_date OR p_birthdate < date '1900-01-01' THEN
    RAISE EXCEPTION 'invalid birthdate' USING ERRCODE = '22007';
  END IF;

  expected_year := EXTRACT(YEAR FROM p_birthdate)::integer;
  expected_age := EXTRACT(YEAR FROM age(current_date, p_birthdate))::integer;
  expected_month := lower(to_char(p_birthdate, 'FMMonth'));

  IF expected_age < 13 OR expected_age > 120 THEN
    RAISE EXCEPTION 'you must be at least 13 years old' USING ERRCODE = '42501';
  END IF;

  IF p_year_answer = expected_year THEN score := score + 1; END IF;
  IF p_age_answer IN (
    EXTRACT(YEAR FROM current_date)::integer - expected_year,
    EXTRACT(YEAR FROM current_date)::integer - expected_year - 1
  ) THEN score := score + 1; END IF;
  IF answer_month = expected_month OR
     (length(answer_month) >= 3 AND left(expected_month, length(answer_month)) = answer_month) THEN
    score := score + 1;
  END IF;

  IF score < 2 THEN
    RAISE EXCEPTION 'age verification answers did not match' USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles
  SET birthdate = p_birthdate,
      date_of_birth = p_birthdate,
      age_verified = true,
      updated_at = pg_catalog.now()
  WHERE id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile not found' USING ERRCODE = 'P0002';
  END IF;
  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.verify_my_age(date, integer, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_my_age(date, integer, integer, text) TO authenticated;

-- Account settings may change a user's birthdate, but cannot mark the account verified.
-- A changed birthdate invalidates prior verification and must pass verify_my_age again.
CREATE OR REPLACE FUNCTION public.update_my_birthdate(p_birthdate date)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  previous_birthdate date;
  yrs integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_birthdate IS NULL OR p_birthdate > current_date OR p_birthdate < date '1900-01-01' THEN
    RAISE EXCEPTION 'invalid birthdate' USING ERRCODE = '22007';
  END IF;

  yrs := EXTRACT(YEAR FROM age(current_date, p_birthdate))::integer;
  IF yrs < 13 OR yrs > 120 THEN
    RAISE EXCEPTION 'you must be at least 13 years old' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(date_of_birth, birthdate) INTO previous_birthdate
  FROM public.profiles WHERE id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.profiles
  SET birthdate = p_birthdate,
      date_of_birth = p_birthdate,
      age_verified = CASE
        WHEN previous_birthdate IS DISTINCT FROM p_birthdate THEN false
        ELSE age_verified
      END,
      age_exception = CASE
        WHEN previous_birthdate IS DISTINCT FROM p_birthdate THEN false
        ELSE age_exception
      END,
      updated_at = pg_catalog.now()
  WHERE id = auth.uid();
  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.update_my_birthdate(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_my_birthdate(date) TO authenticated;

-- Admin/moderator-only moderation. Client role checks are only presentation.
CREATE OR REPLACE FUNCTION public.moderate_profile(
  p_target_username text,
  p_action text,
  p_reason text DEFAULT NULL,
  p_duration_minutes integer DEFAULT 5
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  caller_role text;
  target public.profiles%ROWTYPE;
  next_warn_count integer;
  next_muted_until timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT role INTO caller_role FROM public.profiles WHERE id = auth.uid();
  IF caller_role NOT IN ('admin', 'mod') THEN
    RAISE EXCEPTION 'moderator access required' USING ERRCODE = '42501';
  END IF;

  IF p_action NOT IN ('warn','mute','unmute','ban','unban','promote','demote') THEN
    RAISE EXCEPTION 'unsupported moderation action' USING ERRCODE = '22023';
  END IF;
  IF p_action IN ('promote','demote') AND caller_role <> 'admin' THEN
    RAISE EXCEPTION 'admin access required' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'mute' AND (p_duration_minutes < 1 OR p_duration_minutes > 10080) THEN
    RAISE EXCEPTION 'mute duration must be between 1 and 10080 minutes' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO target
  FROM public.profiles
  WHERE lower(username) = lower(btrim(p_target_username))
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user not found' USING ERRCODE = 'P0002';
  END IF;
  IF target.role = 'admin' AND p_action IN ('ban','mute','warn','promote','demote') THEN
    RAISE EXCEPTION 'cannot moderate an administrator' USING ERRCODE = '42501';
  END IF;

  CASE p_action
    WHEN 'warn' THEN
      next_warn_count := COALESCE(target.warn_count, 0) + 1;
      next_muted_until := target.muted_until;
      UPDATE public.profiles
      SET warn_count = next_warn_count,
          banned = (next_warn_count >= 5) OR COALESCE(banned, false),
          muted_until = CASE
            WHEN next_warn_count >= 3 AND next_warn_count < 5
              THEN pg_catalog.now() + interval '60 minutes'
            ELSE muted_until
          END,
          updated_at = pg_catalog.now()
      WHERE id = target.id
      RETURNING * INTO target;
    WHEN 'mute' THEN
      UPDATE public.profiles SET muted_until = pg_catalog.now() + make_interval(mins => p_duration_minutes),
        updated_at = pg_catalog.now() WHERE id = target.id RETURNING * INTO target;
    WHEN 'unmute' THEN
      UPDATE public.profiles SET muted_until = NULL, updated_at = pg_catalog.now()
      WHERE id = target.id RETURNING * INTO target;
    WHEN 'ban' THEN
      UPDATE public.profiles SET banned = true, updated_at = pg_catalog.now()
      WHERE id = target.id RETURNING * INTO target;
    WHEN 'unban' THEN
      UPDATE public.profiles SET banned = false, warn_count = 0, updated_at = pg_catalog.now()
      WHERE id = target.id RETURNING * INTO target;
    WHEN 'promote' THEN
      UPDATE public.profiles SET role = 'mod', updated_at = pg_catalog.now()
      WHERE id = target.id RETURNING * INTO target;
    WHEN 'demote' THEN
      UPDATE public.profiles SET role = 'user', updated_at = pg_catalog.now()
      WHERE id = target.id RETURNING * INTO target;
  END CASE;

  RETURN jsonb_build_object(
    'id', target.id,
    'username', target.username,
    'role', target.role,
    'warn_count', target.warn_count,
    'banned', target.banned,
    'muted_until', target.muted_until,
    'action', p_action,
    'reason', left(COALESCE(p_reason, ''), 500)
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.moderate_profile(text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.moderate_profile(text, text, text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.grant_age_exception(
  p_target_user_id uuid,
  p_reason text DEFAULT NULL
)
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
  IF caller_role NOT IN ('admin','mod') THEN
    RAISE EXCEPTION 'moderator access required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.profiles
  SET age_exception = true,
      age_exception_reason = left(COALESCE(p_reason, ''), 500),
      age_exception_granted_by = auth.uid(),
      age_exception_granted_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = p_target_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile not found' USING ERRCODE = 'P0002';
  END IF;
  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.grant_age_exception(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_age_exception(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_account_deletion()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.profiles
  SET account_deleted = true,
      account_deleted_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile not found' USING ERRCODE = 'P0002';
  END IF;
  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.request_account_deletion() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_account_deletion() TO authenticated;

-- Server-side signup now owns username uniqueness checks instead of browser reads
-- against the private profiles table.
CREATE OR REPLACE FUNCTION public.check_signup(
  p_ip_hash text,
  p_username text,
  p_first text,
  p_last text,
  p_birthdate text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE dob date; yrs integer;
BEGIN
  BEGIN dob := p_birthdate::date; EXCEPTION WHEN OTHERS THEN dob := NULL; END;
  IF dob IS NULL OR dob > current_date OR dob < date '1900-01-01' THEN
    RETURN 'Enter a valid birthdate.';
  END IF;
  yrs := EXTRACT(YEAR FROM age(current_date, dob))::integer;
  IF yrs < 13 THEN RETURN 'You must be 13 or older to create a 360ID.'; END IF;
  IF public.is_profane(p_username) OR public.is_profane(p_first) OR public.is_profane(p_last) THEN
    RETURN 'That name is not allowed. Pick one without profanity.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE lower(username) = lower(btrim(p_username))
  ) THEN
    RETURN 'That username is taken. Choose another.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.signup_ip_log
    WHERE ip_hash = p_ip_hash AND created_at > pg_catalog.now() - interval '1 hour'
  ) THEN
    RETURN 'An account was already created from this network in the last hour. Try again later.';
  END IF;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.check_signup(text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_signup(text, text, text, text, text) TO service_role;

-- The auth trigger must not treat an unverified user-supplied birthdate as proof.
-- signup-guard will set age_verified after its server-side verification succeeds.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  _username text;
  _email text;
  _avatar text;
  _dob date;
BEGIN
  _username := COALESCE(
    NEW.raw_user_meta_data->>'username',
    NEW.raw_user_meta_data->>'preferred_username',
    NEW.raw_user_meta_data->>'user_name',
    split_part(COALESCE(NEW.email, ''), '@', 1)
  );
  _username := left(regexp_replace(_username, '[^a-zA-Z0-9_]', '_', 'g'), 32);
  IF _username = '' OR _username = '_' THEN _username := NULL; END IF;

  _email := NEW.email;
  _avatar := COALESCE(
    NEW.raw_user_meta_data->>'avatar_url',
    NEW.raw_user_meta_data->>'picture'
  );

  BEGIN
    _dob := (NEW.raw_user_meta_data->>'birthdate')::date;
  EXCEPTION WHEN OTHERS THEN
    _dob := NULL;
  END;

  INSERT INTO public.profiles (
    id, username, email, avatar_url,
    birthdate, date_of_birth, age_verified, email_verified,
    avatar_style, avatar_seed,
    display_name, first_name, last_name,
    created_at, updated_at
  )
  VALUES (
    NEW.id,
    _username,
    _email,
    _avatar,
    _dob,
    _dob,
    false,
    (NEW.email_confirmed_at IS NOT NULL),
    NULLIF(NEW.raw_user_meta_data->>'avatar_style', ''),
    NULLIF(NEW.raw_user_meta_data->>'avatar_seed', ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
    NEW.raw_user_meta_data->>'first_name',
    NEW.raw_user_meta_data->>'last_name',
    pg_catalog.now(),
    pg_catalog.now()
  )
  ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
    display_name = COALESCE(public.profiles.display_name, EXCLUDED.display_name),
    first_name = COALESCE(public.profiles.first_name, EXCLUDED.first_name),
    last_name = COALESCE(public.profiles.last_name, EXCLUDED.last_name),
    birthdate = COALESCE(public.profiles.birthdate, EXCLUDED.birthdate),
    date_of_birth = COALESCE(public.profiles.date_of_birth, EXCLUDED.date_of_birth),
    avatar_style = COALESCE(public.profiles.avatar_style, EXCLUDED.avatar_style),
    avatar_seed = COALESCE(public.profiles.avatar_seed, EXCLUDED.avatar_seed),
    email_verified = (NEW.email_confirmed_at IS NOT NULL) OR public.profiles.email_verified,
    updated_at = pg_catalog.now();

  RETURN NEW;
END;
$function$;
