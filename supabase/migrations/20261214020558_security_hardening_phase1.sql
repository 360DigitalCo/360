-- Security hardening phase 1.
-- Rollback notes:
--   profiles_public: ALTER VIEW public.profiles_public RESET (security_invoker);
--     then restore grants to anon/authenticated as required.
--   age_verification_queue: GRANT ALL ON public.age_verification_queue TO anon, authenticated;
--   inbox insert: GRANT INSERT ON public.inbox TO anon, authenticated;
--     recreate policy "edge functions can insert" ON public.inbox FOR INSERT TO public WITH CHECK (true).
--   RPC guards: restore previous function bodies and EXECUTE grants from pre-migration schema snapshot.
-- This migration deliberately leaves base profiles grants and profile RLS unchanged for the next,
-- caller-mapped phase; it does not alter user signup/chat/account writes.

ALTER VIEW public.profiles_public SET (security_invoker = true);
REVOKE ALL PRIVILEGES ON public.profiles_public FROM anon, authenticated;
GRANT SELECT ON public.profiles_public TO authenticated;
CREATE OR REPLACE VIEW public.profiles_public AS
SELECT id, username, avatar_url, avatar_style, avatar_seed, tag, role,
       game_activity, current_activity, is_bot, created_at
FROM public.profiles
WHERE COALESCE(profile_public, true) = true;
ALTER VIEW public.profiles_public SET (security_invoker = true);

REVOKE ALL PRIVILEGES ON public.age_verification_queue FROM anon, authenticated;

DROP POLICY IF EXISTS "edge functions can insert" ON public.inbox;
REVOKE INSERT ON public.inbox FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ai_membership_family(p_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT CASE
    WHEN p.membership_revoked THEN 'free'
    WHEN p.membership_tier = 'premium_lifetime' THEN 'premium'
    WHEN p.membership_tier IS NULL THEN 'free'
    WHEN p.premium_until IS NULL OR p.premium_until <= pg_catalog.now() THEN 'free'
    WHEN p.membership_tier LIKE 'premium%' THEN 'premium'
    WHEN p.membership_tier LIKE 'pro%' THEN 'pro'
    WHEN p.membership_tier LIKE 'lite%' THEN 'lite'
    ELSE 'free'
  END
  FROM public.profiles AS p
  WHERE p.id = p_user_id
    AND (auth.role() = 'service_role' OR p_user_id = auth.uid());
$function$;

CREATE OR REPLACE FUNCTION public._is_admin(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT
    (auth.role() = 'service_role' OR uid = auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.profiles AS p
      WHERE p.id = uid AND p.role = 'admin'
    );
$function$;

CREATE OR REPLACE FUNCTION public.get_unread_counts(p_user_id uuid)
RETURNS TABLE(room_type text, room_id text, unread_count bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF auth.role() <> 'service_role' AND p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not authorized to read another user''s unread counts'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT 'channel'::text, c.id::text, pg_catalog.count(m.id)
  FROM public.channels AS c
  JOIN public.server_members AS sm
    ON sm.server_id = c.server_id AND sm.user_id = p_user_id
  JOIN public.messages AS m
    ON m.channel_id = c.id
   AND m.deleted_at IS NULL
   AND m.user_id <> p_user_id
   AND m.created_at > COALESCE(
     (SELECT lr.last_read_at
      FROM public.last_read AS lr
      WHERE lr.user_id = p_user_id
        AND lr.room_type = 'channel'
        AND lr.room_id = c.id::text),
     'epoch'::timestamptz)
  GROUP BY c.id
  HAVING pg_catalog.count(m.id) > 0

  UNION ALL

  SELECT 'dm'::text, dm.id::text, pg_catalog.count(dmm.id)
  FROM public.direct_messages AS dm
  JOIN public.dm_participants AS me
    ON me.dm_id = dm.id AND me.user_id = p_user_id
  JOIN public.dm_messages AS dmm
    ON dmm.dm_id = dm.id
   AND dmm.user_id <> p_user_id
   AND dmm.deleted_at IS NULL
   AND dmm.created_at > COALESCE(
     (SELECT lr.last_read_at
      FROM public.last_read AS lr
      WHERE lr.user_id = p_user_id
        AND lr.room_type = 'dm'
        AND lr.room_id = dm.id::text),
     'epoch'::timestamptz)
  GROUP BY dm.id
  HAVING pg_catalog.count(dmm.id) > 0;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_unread_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_unread_counts(uuid) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.clear_room_notifications(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.increment_thread_count(bigint) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_channel_message(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
