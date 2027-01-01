import { createClient } from 'jsr:@supabase/supabase-js@2';
import sanitizeHtml from 'npm:sanitize-html@2.13.0';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const BUCKET = 'mail-attachments';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Relaxed-but-still-script-free allowlist. Real-world HTML email (and the
// composer's raw-HTML mode) relies on full documents, <style> blocks, table
// layout attributes, and classes — none of which is a script-execution risk.
// allowVulnerableTags silences sanitize-html's <style> warning: that warning
// is about CSS-exfiltration attacks targeting sensitive data already present
// in the page (e.g. CSRF tokens via attribute-selector tricks). Rendered
// output here goes into a sandboxed iframe (no allow-scripts) containing
// nothing but the email body itself — no secrets to exfiltrate — so this is
// a deliberate, scoped tradeoff, not an oversight.
const SANITIZE_OPTS = {
  allowedTags: [
    'html','head','body','title','meta','style','center',
    'p','br','b','strong','i','em','u','s','strike','span','div','a','img',
    'ul','ol','li','blockquote','h1','h2','h3','h4','h5','h6','hr',
    'table','thead','tbody','tfoot','tr','td','th','code','pre','font','sub','sup','small','big',
  ],
  allowedAttributes: {
    a:    ['href','title','target','rel'],
    img:  ['src','alt','width','height','style','align','border'],
    meta: ['charset','name','content'],
    '*':  ['style','class','id','align','valign','bgcolor','border','cellpadding','cellspacing','dir','lang','width','height'],
    font: ['color','size','face'],
    td:   ['colspan','rowspan'],
    th:   ['colspan','rowspan'],
  },
  allowedStyles: {
    '*': {
      color: [/^.*$/], 'background-color': [/^.*$/], background: [/^.*$/],
      'font-size': [/^.*$/], 'font-weight': [/^.*$/], 'font-style': [/^.*$/], 'font-family': [/^.*$/],
      'text-align': [/^.*$/], 'text-decoration': [/^.*$/], 'line-height': [/^.*$/],
      border: [/^.*$/], 'border-radius': [/^.*$/], padding: [/^.*$/], margin: [/^.*$/],
      'box-shadow': [/^.*$/], width: [/^.*$/], 'max-width': [/^.*$/], height: [/^.*$/],
      display: [/^.*$/], 'vertical-align': [/^.*$/],
    },
  },
  allowedSchemes: ['http','https','mailto','data'],
  allowedSchemesByTag: { img: ['http','https','data'] },
  disallowedTagsMode: 'discard' as const,
  allowVulnerableTags: true,
};
function clean(html: string | null | undefined): string | null {
  if (!html) return null;
  return sanitizeHtml(html, SANITIZE_OPTS);
}

const MAX_ATTACHMENT_BYTES = 24 * 1024 * 1024;
const MAX_TOTAL_ATTACHMENT_BYTES = 24 * 1024 * 1024;
const PRIVATE_BUCKET = 'mail-attachments-private';

type IncomingAttachment = {
  filename?: string;
  content?: string;
  content_type?: string;
  content_id?: string;
  content_disposition?: string;
};

type StoredAttachment = {
  filename: string;
  content_type: string;
  size: number;
  content_id: string | null;
  content_disposition: string | null;
  storage_bucket: string;
  storage_paths: { owner_id: string; path: string }[];
  download_url: null;
};

function json(data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function safeHeader(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const result = value.trim();
  if (!result || result.length > 4000 || /[\r\n]/.test(result)) return null;
  return result;
}

function parseAttachments(value: unknown): IncomingAttachment[] {
  if (!Array.isArray(value)) return [];
  if (value.length > 20) throw new Error('A message can include up to 20 attachments.');
  let totalSize = 0;
  return value.map((raw: unknown) => {
    if (!raw || typeof raw !== 'object') throw new Error('An attachment is invalid.');
    const item = raw as IncomingAttachment;
    if (typeof item.content !== 'string' || !item.content) throw new Error('An attachment is missing its file content.');
    let bytes: Uint8Array;
    try { bytes = Uint8Array.from(atob(item.content), char => char.charCodeAt(0)); }
    catch { throw new Error('An attachment contains invalid base64 data.'); }
    if (bytes.byteLength > MAX_ATTACHMENT_BYTES) throw new Error('Each attachment must be 24 MB or smaller.');
    totalSize += bytes.byteLength;
    if (totalSize > MAX_TOTAL_ATTACHMENT_BYTES) throw new Error('Combined attachments must be 24 MB or smaller.');
    return {
      filename: String(item.filename || 'attachment').replace(/[\/\\\u0000-\u001f]/g, '_').slice(0, 240),
      content: item.content,
      content_type: String(item.content_type || 'application/octet-stream').slice(0, 160),
      content_id: safeHeader(item.content_id),
      content_disposition: item.content_disposition === 'inline' ? 'inline' : 'attachment',
    };
  });
}

async function profileIdsForMailbox(sbAdmin: ReturnType<typeof createClient>, mailbox: string) {
  const { data, error } = await sbAdmin.from('profiles').select('id').eq('mail_address', mailbox);
  if (error) throw new Error('Could not verify the recipient mailbox: ' + error.message);
  return [...new Set((data || []).map((profile: { id: string }) => profile.id).filter(Boolean))];
}

async function uploadAttachmentsForOwners(
  sbAdmin: ReturnType<typeof createClient>,
  ownerIds: string[],
  attachments: IncomingAttachment[],
): Promise<StoredAttachment[]> {
  const created: { bucket: string; path: string }[] = [];
  try {
    const result: StoredAttachment[] = [];
    for (const attachment of attachments) {
      const bytes = Uint8Array.from(atob(attachment.content!), char => char.charCodeAt(0));
      const safeName = (attachment.filename || 'attachment').replace(/[^a-zA-Z0-9._-]/g, '_');
      const paths: { owner_id: string; path: string }[] = [];
      for (const ownerId of ownerIds) {
        const path = ownerId + '/' + crypto.randomUUID() + '-' + safeName;
        const { error } = await sbAdmin.storage.from(PRIVATE_BUCKET).upload(path, bytes, {
          contentType: attachment.content_type || 'application/octet-stream',
          upsert: false,
        });
        if (error) throw new Error('Could not safely store attachment ' + attachment.filename + ': ' + error.message);
        paths.push({ owner_id: ownerId, path });
        created.push({ bucket: PRIVATE_BUCKET, path });
      }
      result.push({
        filename: attachment.filename || 'attachment',
        content_type: attachment.content_type || 'application/octet-stream',
        size: bytes.byteLength,
        content_id: attachment.content_id || null,
        content_disposition: attachment.content_disposition || 'attachment',
        storage_bucket: PRIVATE_BUCKET,
        storage_paths: paths,
        download_url: null,
      });
    }
    return result;
  } catch (error) {
    if (created.length) {
      await sbAdmin.storage.from(PRIVATE_BUCKET).remove(created.map(file => file.path));
    }
    throw error;
  }
}

async function removeStoredAttachments(sbAdmin: ReturnType<typeof createClient>, attachments: StoredAttachment[]) {
  const paths = attachments.flatMap(item => item.storage_paths.map(entry => entry.path));
  if (paths.length) {
    const { error } = await sbAdmin.storage.from(PRIVATE_BUCKET).remove(paths);
    if (error) console.error('Could not clean up an unsaved mail attachment:', error.message);
  }
}

async function queryExistingRequest(
  sbAdmin: ReturnType<typeof createClient>,
  senderEmail: string,
  clientRequestId: string,
) {
  const { data, error } = await sbAdmin.from('inbox_readable')
    .select('id,status,resend_id,scheduled_at')
    .eq('owner_email', senderEmail)
    .eq('client_request_id', clientRequestId)
    .maybeSingle();
  if (error) throw new Error('Could not check whether this message was already submitted: ' + error.message);
  return data;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ error: 'Unauthorized' }, 401);

  const sb = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: { user }, error: userErr } = await sb.auth.getUser();
  if (userErr || !user) return json({ error: 'Unauthorized' }, 401);

  const sbAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const { data: profile, error: profileError } = await sbAdmin
    .from('profiles')
    .select('id,mail_address')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError || !profile?.mail_address) {
    return json({ error: 'No 360Mail address is assigned to this account.' }, 403);
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return json({ error: 'Invalid JSON request body.' }, 400); }

  const to = typeof body.to === 'string' ? body.to.trim() : '';
  const toAddr = to.toLowerCase();
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const html = typeof body.html === 'string' ? body.html : '';
  const text = typeof body.text === 'string' ? body.text : '';
  if (!to || !subject || (!html && !text)) return json({ error: 'To, subject, and message are required.' }, 400);
  if (subject.length > 998 || html.length + text.length > 1_000_000) return json({ error: 'The subject or message is too large.' }, 413);
  if (!/^[^\s<>,;]+@[^\s<>,;]+$/.test(toAddr)) return json({ error: 'Enter one valid recipient address.' }, 400);

  const senderEmail = String(profile.mail_address).toLowerCase();
  const senderUserId = user.id;
  const isInternal = toAddr.endsWith('@360-search.com') || toAddr.endsWith('@mail.360-search.com');
  let recipientIds: string[] = [];
  if (isInternal) {
    try { recipientIds = await profileIdsForMailbox(sbAdmin, toAddr); }
    catch (error) { return json({ error: error instanceof Error ? error.message : 'Could not verify the recipient.' }, 503); }
    if (!recipientIds.length) return json({ error: 'That 360 Mail address is not assigned to an account.' }, 404);
  }

  const clientRequestId = typeof body.clientRequestId === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.clientRequestId)
    ? body.clientRequestId
    : crypto.randomUUID();
  try {
    const existing = await queryExistingRequest(sbAdmin, senderEmail, clientRequestId);
    if (existing) {
      return json({
        success: true,
        duplicate: true,
        delivery: existing.status === 'scheduled' ? 'scheduled' : 'already-sent',
        resendId: existing.resend_id || null,
        scheduledAt: existing.scheduled_at || null,
      });
    }
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Could not verify duplicate submission.' }, 503);
  }

  const rawAttachments: IncomingAttachment[] = [];
  try {
    rawAttachments.push(...parseAttachments(body.attachments));
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Attachment validation failed.' }, 400);
  }
  const cleanHtml = clean(html) || (text ? null : '');
  const expiryRaw = typeof body.expiresAt === 'string' ? body.expiresAt : null;
  const expiresAt = expiryRaw ? new Date(expiryRaw) : null;
  if (expiresAt && (!Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= Date.now())) {
    return json({ error: 'The expiration time must be in the future.' }, 400);
  }
  const selfDestruct = body.selfDestruct === true;
  const scheduleRaw = typeof body.scheduledAt === 'string' ? body.scheduledAt : null;
  const scheduleDate = scheduleRaw ? new Date(scheduleRaw) : null;
  if (scheduleRaw && (!scheduleDate || !Number.isFinite(scheduleDate.getTime()) || scheduleDate.getTime() <= Date.now() + 30000)) {
    return json({ error: 'Choose a scheduled time at least 30 seconds in the future.' }, 400);
  }

  const inReplyTo = safeHeader(body.inReplyTo);
  const referencesHeader = safeHeader(body.references);
  const internalMessageId = isInternal ? '<' + crypto.randomUUID() + '@360-search.com>' : null;
  const requestedThreadKey = safeHeader(body.threadKey);
  const threadKey = requestedThreadKey || (referencesHeader ? referencesHeader.split(/\s+/)[0] || null : null) || inReplyTo || internalMessageId;

  let senderAttachments: StoredAttachment[] = [];
  let recipientAttachments: StoredAttachment[] = [];
  try {
    senderAttachments = await uploadAttachmentsForOwners(sbAdmin, [senderUserId], rawAttachments);

    if (scheduleDate) {
      const { error } = await sbAdmin.from('inbox').insert({
        owner_email: senderEmail,
        sender_user_id: senderUserId,
        client_request_id: clientRequestId,
        direction: 'out',
        from_addr: senderEmail,
        to_addr: toAddr,
        subject,
        body_html: cleanHtml,
        body_text: text || null,
        attachments: senderAttachments,
        resend_id: null,
        read: true,
        status: 'scheduled',
        scheduled_at: scheduleDate.toISOString(),
        expires_at: expiresAt ? expiresAt.toISOString() : null,
        self_destruct: selfDestruct,
        in_reply_to: inReplyTo,
        references_header: referencesHeader,
        message_id: internalMessageId,
        thread_key: threadKey,
      });
      if (error) throw error;
      return json({ success: true, delivery: 'scheduled', scheduledAt: scheduleDate.toISOString(), clientRequestId });
    }

    if (isInternal) {
      recipientAttachments = await uploadAttachmentsForOwners(sbAdmin, recipientIds, rawAttachments);
      const sentRow = await sbAdmin.from('inbox').insert({
        owner_email: senderEmail,
        sender_user_id: senderUserId,
        client_request_id: clientRequestId,
        direction: 'out',
        from_addr: senderEmail,
        to_addr: toAddr,
        subject,
        body_html: cleanHtml,
        body_text: text || null,
        attachments: senderAttachments,
        resend_id: null,
        read: true,
        status: 'sent',
        in_reply_to: inReplyTo,
        references_header: referencesHeader,
        message_id: internalMessageId,
        thread_key: threadKey,
      }).select('id').single();
      if (sentRow.error) {
        if (sentRow.error.code === '23505') {
          await removeStoredAttachments(sbAdmin, senderAttachments);
          await removeStoredAttachments(sbAdmin, recipientAttachments);
          const existing = await queryExistingRequest(sbAdmin, senderEmail, clientRequestId);
          if (existing) return json({ success: true, duplicate: true, delivery: 'already-sent' });
        }
        throw sentRow.error;
      }

      const recipientRow = await sbAdmin.from('inbox').insert({
        owner_email: toAddr,
        sender_user_id: senderUserId,
        client_request_id: clientRequestId,
        direction: 'in',
        from_addr: senderEmail,
        to_addr: toAddr,
        subject,
        body_html: cleanHtml,
        body_text: text || null,
        attachments: recipientAttachments,
        resend_id: null,
        read: false,
        status: 'sent',
        expires_at: expiresAt ? expiresAt.toISOString() : null,
        self_destruct: selfDestruct,
        in_reply_to: inReplyTo,
        references_header: referencesHeader,
        message_id: internalMessageId,
        thread_key: threadKey,
      });
      if (recipientRow.error) {
        await sbAdmin.from('inbox').delete().eq('id', sentRow.data.id);
        await removeStoredAttachments(sbAdmin, senderAttachments);
        await removeStoredAttachments(sbAdmin, recipientAttachments);
        throw recipientRow.error;
      }
      return json({ success: true, delivery: 'internal', clientRequestId });
    }

    if (!RESEND_API_KEY) throw new Error('Email service is not configured.');
    const resendAttachments = rawAttachments.map(item => ({
      filename: item.filename,
      content: item.content,
      content_type: item.content_type,
      content_id: item.content_id || undefined,
      content_disposition: item.content_disposition || undefined,
    }));
    const headers: Record<string, string> = {};
    if (inReplyTo) headers['In-Reply-To'] = inReplyTo;
    if (referencesHeader) headers['References'] = referencesHeader;

    const resendResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + RESEND_API_KEY,
        'Content-Type': 'application/json',
        'Idempotency-Key': '360mail-' + clientRequestId,
      },
      body: JSON.stringify({
        from: senderEmail,
        to: [toAddr],
        subject,
        html: cleanHtml || undefined,
        text: text || '',
        headers: Object.keys(headers).length ? headers : undefined,
        attachments: resendAttachments.length ? resendAttachments : undefined,
      }),
    });
    const resendData = await resendResponse.json() as Record<string, unknown>;
    if (!resendResponse.ok) {
      await removeStoredAttachments(sbAdmin, senderAttachments);
      return json({ error: resendData.message || resendData.error || 'The email provider rejected this message.' }, 502);
    }

    let providerMessageId: string | null = typeof resendData.message_id === 'string' ? resendData.message_id : null;
    if (!providerMessageId && typeof resendData.id === 'string') {
      try {
        const retrieveResponse = await fetch('https://api.resend.com/emails/' + encodeURIComponent(resendData.id), {
          headers: { 'Authorization': 'Bearer ' + RESEND_API_KEY },
        });
        if (retrieveResponse.ok) {
          const detail = await retrieveResponse.json() as Record<string, unknown>;
          providerMessageId = typeof detail.message_id === 'string' ? detail.message_id : null;
        }
      } catch (error) {
        console.warn('Sent mail Message-ID could not be retrieved:', error);
      }
    }

    const saved = await sbAdmin.from('inbox').insert({
      owner_email: senderEmail,
      sender_user_id: senderUserId,
      client_request_id: clientRequestId,
      direction: 'out',
      from_addr: senderEmail,
      to_addr: toAddr,
      subject,
      body_html: cleanHtml,
      body_text: text || null,
      attachments: senderAttachments,
      resend_id: typeof resendData.id === 'string' ? resendData.id : null,
      read: true,
      status: 'sent',
      in_reply_to: inReplyTo,
      references_header: referencesHeader,
      message_id: providerMessageId,
      thread_key: threadKey || providerMessageId,
    }).select('id').single();

    if (saved.error) {
      if (saved.error.code === '23505') {
        const existing = await queryExistingRequest(sbAdmin, senderEmail, clientRequestId);
        if (existing) {
          await removeStoredAttachments(sbAdmin, senderAttachments);
          return json({ success: true, duplicate: true, delivery: 'external', resendId: resendData.id });
        }
      }
      await removeStoredAttachments(sbAdmin, senderAttachments);
      console.error('Mail was sent externally but its Sent copy could not be saved:', saved.error.message);
      return json({
        success: true,
        delivery: 'external',
        id: resendData.id || null,
        sentCopySaved: false,
        warning: 'The message was accepted for delivery, but its Sent-folder copy could not be saved. Do not resend it.',
      });
    }
    return json({ success: true, delivery: 'external', id: resendData.id || null, clientRequestId });
  } catch (error) {
    await removeStoredAttachments(sbAdmin, senderAttachments);
    await removeStoredAttachments(sbAdmin, recipientAttachments);
    console.error('360 Mail send failed:', error);
    return json({ error: error instanceof Error ? error.message : 'Could not send this message.' }, 500);
  }
});