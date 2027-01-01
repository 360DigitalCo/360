CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  _username  text;
  _email     text;
  _avatar    text;
  _dob       date;
  _age_ok    boolean;
  _provider  text := COALESCE(NEW.raw_app_meta_data->>'provider', 'email');
  _meta      jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
BEGIN
  -- Microsoft Azure exposes a human-readable name as name/full_name and
  -- account identifiers as preferred_username. Prefer the display name
  -- for 360 usernames so the email address is not turned into the handle.
  IF _provider = 'azure' THEN
    _username := COALESCE(
      NULLIF(BTRIM(_meta->>'full_name'), ''),
      NULLIF(BTRIM(_meta->>'name'), ''),
      NULLIF(BTRIM(CONCAT_WS(
        ' ',
        NULLIF(BTRIM(_meta->>'given_name'), ''),
        NULLIF(BTRIM(_meta->>'family_name'), '')
      )), ''),
      NULLIF(BTRIM(_meta->>'username'), ''),
      NULLIF(BTRIM(_meta->>'preferred_username'), ''),
      NULLIF(BTRIM(_meta->>'user_name'), ''),
      SPLIT_PART(COALESCE(NEW.email, ''), '@', 1)
    );
  ELSE
    _username := COALESCE(
      NULLIF(BTRIM(_meta->>'username'), ''),
      NULLIF(BTRIM(_meta->>'preferred_username'), ''),
      NULLIF(BTRIM(_meta->>'user_name'), ''),
      SPLIT_PART(COALESCE(NEW.email, ''), '@', 1)
    );
  END IF;

  _username := LEFT(REGEXP_REPLACE(_username, '[^a-zA-Z0-9_]', '_', 'g'), 32);
  IF _username = '' OR _username = '_' THEN
    _username := NULL;
  END IF;

  _email := NEW.email;
  _avatar := COALESCE(
    _meta->>'avatar_url',
    _meta->>'picture'
  );

  BEGIN
    _dob := (_meta->>'birthdate')::date;
  EXCEPTION WHEN OTHERS THEN
    _dob := NULL;
  END;

  IF _dob IS NOT NULL THEN
    _age_ok := (DATE_PART('year', AGE(CURRENT_DATE, _dob)) >= 13);
  ELSE
    _age_ok := false;
  END IF;

  INSERT INTO public.profiles (
    id, username, email, avatar_url,
    date_of_birth, age_verified, email_verified,
    display_name, first_name, last_name,
    created_at, updated_at
  )
  VALUES (
    NEW.id,
    _username,
    _email,
    _avatar,
    _dob,
    _age_ok,
    (NEW.email_confirmed_at IS NOT NULL),
    COALESCE(
      NULLIF(BTRIM(_meta->>'full_name'), ''),
      NULLIF(BTRIM(_meta->>'name'), ''),
      NULLIF(BTRIM(CONCAT_WS(
        ' ',
        NULLIF(BTRIM(_meta->>'given_name'), ''),
        NULLIF(BTRIM(_meta->>'family_name'), '')
      )), '')
    ),
    COALESCE(NULLIF(BTRIM(_meta->>'first_name'), ''), NULLIF(BTRIM(_meta->>'given_name'), '')),
    COALESCE(NULLIF(BTRIM(_meta->>'last_name'), ''), NULLIF(BTRIM(_meta->>'family_name'), '')),
    now(),
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    email          = COALESCE(EXCLUDED.email, profiles.email),
    avatar_url     = COALESCE(EXCLUDED.avatar_url, profiles.avatar_url),
    display_name   = COALESCE(profiles.display_name, EXCLUDED.display_name),
    email_verified = (NEW.email_confirmed_at IS NOT NULL) OR profiles.email_verified,
    updated_at     = now();

  RETURN NEW;
END;
$function$;
