-- 360 Mail mailbox rules.
-- Rules are evaluated by the signed-in Mail client. Archive, Spam and Trash
-- dispositions remain browser-local, matching the existing workspace model.

CREATE TABLE IF NOT EXISTS public.mail_rules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_email text NOT NULL,
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
    conditions jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(conditions) = 'object'),
    actions jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(actions) = 'object'),
    enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mail_rules_owner_created_idx
    ON public.mail_rules (owner_email, created_at DESC);

ALTER TABLE public.mail_rules ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.mail_rules TO authenticated;

DROP POLICY IF EXISTS mail_rules_select_own ON public.mail_rules;
CREATE POLICY mail_rules_select_own
    ON public.mail_rules
    FOR SELECT
    TO authenticated
    USING (
        owner_email = (
            SELECT p.mail_address
            FROM public.profiles p
            WHERE p.id = auth.uid()
            LIMIT 1
        )
    );

DROP POLICY IF EXISTS mail_rules_insert_own ON public.mail_rules;
CREATE POLICY mail_rules_insert_own
    ON public.mail_rules
    FOR INSERT
    TO authenticated
    WITH CHECK (
        owner_email = (
            SELECT p.mail_address
            FROM public.profiles p
            WHERE p.id = auth.uid()
            LIMIT 1
        )
    );

DROP POLICY IF EXISTS mail_rules_update_own ON public.mail_rules;
CREATE POLICY mail_rules_update_own
    ON public.mail_rules
    FOR UPDATE
    TO authenticated
    USING (
        owner_email = (
            SELECT p.mail_address
            FROM public.profiles p
            WHERE p.id = auth.uid()
            LIMIT 1
        )
    )
    WITH CHECK (
        owner_email = (
            SELECT p.mail_address
            FROM public.profiles p
            WHERE p.id = auth.uid()
            LIMIT 1
        )
    );

DROP POLICY IF EXISTS mail_rules_delete_own ON public.mail_rules;
CREATE POLICY mail_rules_delete_own
    ON public.mail_rules
    FOR DELETE
    TO authenticated
    USING (
        owner_email = (
            SELECT p.mail_address
            FROM public.profiles p
            WHERE p.id = auth.uid()
            LIMIT 1
        )
    );
