-- Add the verified Ethan account to the explicitly curated public team profiles.
-- Keep the profile's email private even though the existing RPC returns email for other team members.
CREATE OR REPLACE FUNCTION public.get_360_team_profiles()
RETURNS TABLE(
  id uuid,
  username text,
  display_name text,
  email text,
  avatar_url text,
  role text,
  tag text,
  bio text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT
    p.id,
    p.username,
    p.display_name,
    CASE
      WHEN p.id = '6c61f3c8-aad0-4042-b1bd-7a4756419639'::uuid THEN NULL::text
      ELSE p.email
    END AS email,
    p.avatar_url,
    p.role,
    p.tag,
    p.bio
  FROM public.profiles AS p
  WHERE p.id = ANY (ARRAY[
    'b78d93e5-2985-4862-ab4d-216173a94fd7'::uuid,
    '776cedd9-a9e9-468a-bbf4-da459b52754d'::uuid,
    '3c05e61f-43ed-44f6-b79a-5a0316df166b'::uuid,
    '289aba4e-abd0-4ec6-ba6c-cce0001fd2b8'::uuid,
    '6c61f3c8-aad0-4042-b1bd-7a4756419639'::uuid
  ])
  ORDER BY array_position(
    ARRAY[
      'b78d93e5-2985-4862-ab4d-216173a94fd7'::uuid,
      '776cedd9-a9e9-468a-bbf4-da459b52754d'::uuid,
      '3c05e61f-43ed-44f6-b79a-5a0316df166b'::uuid,
      '289aba4e-abd0-4ec6-ba6c-cce0001fd2b8'::uuid,
      '6c61f3c8-aad0-4042-b1bd-7a4756419639'::uuid
    ],
    p.id
  );
$function$;
