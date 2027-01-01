-- Store receiving-provider authentication verdicts separately from user-writable mail.
-- The service role is the only writer; authenticated mail owners can read their own verdicts.

CREATE TABLE IF NOT EXISTS public.mail_authentication (
    inbox_id uuid PRIMARY KEY REFERENCES public.inbox(id) ON DELETE CASCADE,
    owner_email_hash text NOT NULL,
    spf_status text CHECK (spf_status IS NULL OR spf_status IN ('pass','fail','gray','processing_failed','disabled','unknown')),
    dkim_status text CHECK (dkim_status IS NULL OR dkim_status IN ('pass','fail','gray','processing_failed','disabled','unknown')),
    dmarc_status text CHECK (dmarc_status IS NULL OR dmarc_status IN ('pass','fail','gray','processing_failed','disabled','unknown')),
    recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mail_authentication_owner_hash_idx
    ON public.mail_authentication (owner_email_hash);

ALTER TABLE public.mail_authentication ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mail_authentication FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.mail_authentication FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.mail_authentication TO authenticated;
GRANT INSERT, SELECT ON TABLE public.mail_authentication TO service_role;

DROP POLICY IF EXISTS mail_authentication_select_own ON public.mail_authentication;
CREATE POLICY mail_authentication_select_own
    ON public.mail_authentication
    FOR SELECT
    TO authenticated
    USING (
        owner_email_hash = (
            SELECT mail_internal._mail_hash(p.mail_address)
            FROM public.profiles p
            WHERE p.id = auth.uid()
            LIMIT 1
        )
    );

CREATE OR REPLACE VIEW public.inbox_readable
WITH (security_invoker = true)
AS
SELECT
    i.id,
    mail_internal._mail_decrypt(i.owner_email) AS owner_email,
    i.direction,
    mail_internal._mail_decrypt(i.from_addr) AS from_addr,
    mail_internal._mail_decrypt(i.to_addr) AS to_addr,
    mail_internal._mail_decrypt(i.subject) AS subject,
    mail_internal._mail_decrypt(i.body_html) AS body_html,
    mail_internal._mail_decrypt(i.body_text) AS body_text,
    i.resend_id,
    i.read,
    i.starred,
    i.received_at,
    i.attachments,
    i.status,
    i.scheduled_at,
    i.expires_at,
    i.self_destruct,
    a.spf_status,
    a.dkim_status,
    a.dmarc_status
FROM public.inbox AS i
LEFT JOIN public.mail_authentication AS a
    ON a.inbox_id = i.id
   AND a.owner_email_hash = i.owner_email_hash;
