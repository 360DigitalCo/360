-- Durable send idempotency, sender ownership for scheduled delivery, and RFC threading metadata.

ALTER TABLE public.inbox
    ADD COLUMN IF NOT EXISTS sender_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS client_request_id uuid,
    ADD COLUMN IF NOT EXISTS message_id text,
    ADD COLUMN IF NOT EXISTS in_reply_to text,
    ADD COLUMN IF NOT EXISTS references_header text,
    ADD COLUMN IF NOT EXISTS thread_key text;

CREATE UNIQUE INDEX IF NOT EXISTS inbox_owner_request_id_unique
    ON public.inbox (owner_email_hash, client_request_id)
    WHERE client_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS inbox_thread_key_received_idx
    ON public.inbox (owner_email_hash, thread_key, received_at DESC)
    WHERE thread_key IS NOT NULL;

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
    a.dmarc_status,
    i.sender_user_id,
    i.client_request_id,
    i.message_id,
    i.in_reply_to,
    i.references_header,
    i.thread_key
FROM public.inbox AS i
LEFT JOIN public.mail_authentication AS a
    ON a.inbox_id = i.id
   AND a.owner_email_hash = i.owner_email_hash;
