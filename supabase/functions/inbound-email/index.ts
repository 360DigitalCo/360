import { createClient } from 'jsr:@supabase/supabase-js@2';
import sanitizeHtml from 'npm:sanitize-html@2.13.0';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const WEBHOOK_SECRET = Deno.env.get('RESEND_WEBHOOK_SECRET') ?? '';
const PRIVATE_BUCKET = 'mail-attachments-private';
const MAX_ATTACHMENT_BYTES = 24 * 1024 * 1024;
const AUTH_VERDICTS = new Set(['pass','fail','gray','processing_failed','disabled','unknown']);

function normalizedVerdict(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const verdict = value.toLowerCase();
  return AUTH_VERDICTS.has(verdict) ? verdict : null;
}

function normalizeAuthentication(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const auth = value as Record<string, unknown>;
  const result = {
    spf_status: normalizedVerdict(auth.spf),
    dkim_status: normalizedVerdict(auth.dkim),
    dmarc_status: normalizedVerdict(auth.dmarc),
  };
  return Object.values(result).some(Boolean) ? result : null;
}

function constantTimeEqual(left: string, right: string) {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  let mismatch = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) mismatch |= (a[i] || 0) ^ (b[i] || 0);
  return mismatch === 0;
}

const SANITIZE_OPTS = {
  allowedTags: [
    'html','head','body','title','meta','style','center',
    'p','br','b','strong','i','em','u','s','strike','span','div','a','img','picture','source','wbr',
    'ul','ol','li','dl','dt','dd','blockquote','h1','h2','h3','h4','h5','h6','hr',
    'table','caption','colgroup','col','thead','tbody','tfoot','tr','td','th','code','pre','font','sub','sup','small','big',
    'address','time','abbr','cite','q','del','ins','mark','kbd','samp','var','bdi','bdo','figure','figcaption',
    'section','article','header','footer','main','aside',
  ],
  allowedAttributes: {
    a: ['href','title','target','rel','referrerpolicy'],
    img: ['src','srcset','sizes','alt','width','height','style','align','border'],
    source: ['srcset','sizes','type','media'],
    meta: ['charset','name','content'],
    '*': ['style','class','id','align','valign','bgcolor','background','border','cellpadding','cellspacing','hspace','vspace','nowrap','scope','headers','rules','frame','summary','dir','lang','width','height','role'],
    font: ['color','size','face'],
    td: ['colspan','rowspan'],
    th: ['colspan','rowspan'],
  },
  allowedStyles: {
    '*': {
      color: [/^.*$/], 'background-color': [/^.*$/], background: [/^.*$/],
      'font-size': [/^.*$/], 'font-weight': [/^.*$/], 'font-style': [/^.*$/], 'font-family': [/^.*$/],
      'text-align': [/^.*$/], 'text-decoration': [/^.*$/], 'line-height': [/^.*$/],
      border: [/^.*$/], 'border-radius': [/^.*$/], padding: [/^.*$/], margin: [/^.*$/],
      'box-shadow': [/^.*$/], width: [/^.*$/], 'min-width': [/^.*$/], 'max-width': [/^.*$/], height: [/^.*$/], 'min-height': [/^.*$/], 'max-height': [/^.*$/],
      display: [/^.*$/], 'vertical-align': [/^.*$/], 'border-collapse': [/^.*$/], 'border-spacing': [/^.*$/], 'box-sizing': [/^.*$/],
      'background-image': [/^.*$/], 'background-position': [/^.*$/], 'background-repeat': [/^.*$/], 'background-size': [/^.*$/],
      'white-space': [/^.*$/], 'word-break': [/^.*$/], 'overflow-wrap': [/^.*$/], 'text-transform': [/^.*$/], 'letter-spacing': [/^.*$/],
      'text-indent': [/^.*$/], 'list-style': [/^.*$/], 'list-style-type': [/^.*$/], 'float': [/^.*$/], 'clear': [/^.*$/], opacity: [/^.*$/],
    },
  },
  allowedSchemes: ['http','https','mailto'],
  allowedSchemesByTag: { img: ['http','https','data','cid'], source: ['http','https','data','cid'] },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard' as const,
  allowVulnerableTags: true,
};
function clean(html: string | null | undefined): string | null {
  if (!html) return null;
  return sanitizeHtml(html, SANITIZE_OPTS);
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const body = await req.text();

  if (WEBHOOK_SECRET) {
    const svix_id = req.headers.get('svix-id') ?? '';
    const svix_timestamp = req.headers.get('svix-timestamp') ?? '';
    const svix_signature = req.headers.get('svix-signature') ?? '';
    if (!svix_id || !svix_timestamp || !svix_signature)
      return new Response('Missing webhook headers', { status: 400 });

    const timestampSeconds = Number(svix_timestamp);
    if (!Number.isFinite(timestampSeconds) || Math.abs(Date.now() / 1000 - timestampSeconds) > 300) {
      return new Response('Expired webhook timestamp', { status: 401 });
    }

    const signed_content = `${svix_id}.${svix_timestamp}.${body}`;
    const secret_bytes = Uint8Array.from(atob(WEBHOOK_SECRET.replace('whsec_', '')), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', secret_bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signed_content));
    const computed = 'v1,' + btoa(String.fromCharCode(...new Uint8Array(sig)));
    const valid = svix_signature.split(' ').some(signature => constantTimeEqual(signature, computed));
    if (!valid) return new Response('Invalid signature', { status: 401 });
  }

  let event: Record<string, unknown>;
  try { event = JSON.parse(body); }
  catch { return new Response('Invalid JSON', { status: 400 }); }

  if (event.type !== 'email.received') return new Response('ok', { status: 200 });

  if (!event.data || typeof event.data !== 'object' || Array.isArray(event.data)) {
    return new Response('Invalid event data', { status: 400 });
  }
  const meta = event.data as Record<string, unknown>;
  const emailId = meta.email_id as string;
  const toField = meta.to as string | string[];
  const acceptedDomains = ['@360-search.com', '@mail.360-search.com'];
  const toAddresses = [...new Set((Array.isArray(toField) ? toField : [toField])
    .map(value => String(value || '').toLowerCase().trim())
    .filter(address => address && acceptedDomains.some(domain => address.endsWith(domain))))];
  if (!toAddresses.length) return new Response('ok', { status: 200 });

  let bodyHtml: string | null = null;
  let bodyText: string | null = null;
  let attachments: unknown[] = [];
  let messageId: string | null = (meta.message_id as string) || null;
  let inReplyTo: string | null = null;
  let referencesHeader: string | null = null;
  let attachmentMetadata: Record<string, unknown>[] = Array.isArray(meta.attachments) ? meta.attachments as Record<string, unknown>[] : [];
  let fromAddr = meta.from as string;
  let subject = (meta.subject as string) || '(no subject)';
  let authentication: ReturnType<typeof normalizeAuthentication> = null;

  if (emailId && RESEND_API_KEY) {
    try {
      const fullRes = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, {
        headers: { 'Authorization': `Bearer ${RESEND_API_KEY}` },
      });
      if (fullRes.ok) {
        const full = await fullRes.json() as Record<string, unknown>;
        bodyHtml = (full.html as string) || null;
        bodyText = (full.text as string) || null;
        fromAddr = (full.from as string) || fromAddr;
        subject = (full.subject as string) || subject;
        authentication = normalizeAuthentication(full.authentication);
        messageId = (full.message_id as string) || messageId;
        const fullHeaders = full.headers && typeof full.headers === 'object'
          ? full.headers as Record<string, unknown> : {};
        const headerValue = (name: string) => {
          const key = Object.keys(fullHeaders).find(value => value.toLowerCase() === name.toLowerCase());
          const value = key ? fullHeaders[key] : null;
          return typeof value === 'string' ? value.slice(0, 4000) : null;
        };
        inReplyTo = headerValue('in-reply-to');
        referencesHeader = headerValue('references');
        if (Array.isArray(full.attachments)) attachmentMetadata = full.attachments as Record<string, unknown>[];
        // Download URLs are resolved through the receiving attachments API below.
      } else {
        console.error('Resend fetch failed:', await fullRes.text());
      }
    } catch (e) {
      console.error('Error fetching full email from Resend:', e);
    }
  }

  const sb = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const { data: recipientProfiles, error: profileError } = await sb
    .from('profiles')
    .select('id,mail_address')
    .in('mail_address', toAddresses);
  if (profileError) {
    console.error('Could not resolve recipient profile IDs for attachments:', profileError.message);
    return new Response('DB error', { status: 500 });
  }
  const recipientIdsByAddress = new Map<string, string[]>();
  for (const address of toAddresses) recipientIdsByAddress.set(address, []);
  (recipientProfiles || []).forEach((profile: { id: string; mail_address: string }) => {
    const address = String(profile.mail_address || '').toLowerCase().trim();
    const ids = recipientIdsByAddress.get(address);
    if (ids && !ids.includes(profile.id)) ids.push(profile.id);
  });

  const alreadyReceived = new Set<string>();
  if (emailId) {
    const { data: duplicates, error: duplicateError } = await sb.from('inbox_readable')
      .select('owner_email')
      .eq('resend_id', emailId)
      .in('owner_email', toAddresses);
    if (duplicateError) {
      console.error('Could not verify inbound webhook idempotency:', duplicateError.message);
      return new Response('DB error', { status: 500 });
    }
    (duplicates || []).forEach(row => alreadyReceived.add(String(row.owner_email || '').toLowerCase()));
  }

  const downloadMetadata = new Map<string, Record<string, unknown>>();
  if (emailId && RESEND_API_KEY && attachmentMetadata.length) {
    try {
      const listRes = await fetch('https://api.resend.com/emails/receiving/' + emailId + '/attachments', {
        headers: { 'Authorization': 'Bearer ' + RESEND_API_KEY },
      });
      if (listRes.ok) {
        const payload = await listRes.json() as Record<string, unknown>;
        const list = Array.isArray(payload.data) ? payload.data : Array.isArray(payload.attachments) ? payload.attachments : [];
        (list as Record<string, unknown>[]).forEach(item => {
          const id = String(item.id || '');
          if (id) downloadMetadata.set(id, item);
        });
      } else {
        console.error('Resend inbound attachment list failed:', await listRes.text());
      }
    } catch (error) {
      console.error('Could not list Resend inbound attachments:', error);
    }
  }

  const attachmentSources: {
    filename: string;
    content_type: string;
    size: number;
    content_id: string | null;
    content_disposition: string | null;
    bytes: Uint8Array | null;
  }[] = [];

  for (const item of attachmentMetadata) {
    const attachmentId = String(item.id || '');
    const resolved = (attachmentId && downloadMetadata.get(attachmentId)) || item;
    const filename = String(resolved.filename || item.filename || item.name || 'attachment').slice(0, 240);
    const contentType = String(resolved.content_type || item.content_type || item.contentType || 'application/octet-stream').slice(0, 160);
    const size = Number(resolved.size || item.size || 0);
    const contentId = String(resolved.content_id || item.content_id || '').slice(0, 240);
    const contentDisposition = String(resolved.content_disposition || item.content_disposition || '').slice(0, 32);
    let bytes: Uint8Array | null = null;
    const downloadUrl = String(resolved.download_url || '');

    if (downloadUrl) {
      try {
        const parsedUrl = new URL(downloadUrl);
        if (parsedUrl.protocol !== 'https:' || !(parsedUrl.hostname === 'resend.com' || parsedUrl.hostname.endsWith('.resend.com'))) {
          throw new Error('Unexpected attachment download host');
        }
        const download = await fetch(parsedUrl);
        if (!download.ok) throw new Error('Attachment download failed: ' + download.status);
        const declaredSize = Number(download.headers.get('content-length') || 0);
        if (declaredSize > MAX_ATTACHMENT_BYTES || size > MAX_ATTACHMENT_BYTES) throw new Error('Attachment exceeds the 24 MB limit');
        bytes = new Uint8Array(await download.arrayBuffer());
        if (bytes.byteLength > MAX_ATTACHMENT_BYTES) throw new Error('Attachment exceeds the 24 MB limit');
      } catch (error) {
        console.error('Inbound attachment could not be downloaded:', filename, error);
      }
    }

    attachmentSources.push({
      filename,
      content_type: contentType,
      size: Number.isFinite(size) && size >= 0 ? size : 0,
      content_id: contentId || null,
      content_disposition: contentDisposition || null,
      bytes,
    });
  }

  const cleanBodyHtml = clean(bodyHtml);
  const cleanBodyText = bodyText || (cleanBodyHtml
    ? sanitizeHtml(cleanBodyHtml, { allowedTags: [], allowedAttributes: {} }).replace(/\s+/g, ' ').trim()
    : null);
  const referenceIds = [
    referencesHeader ? referencesHeader.trim().split(/\s+/)[0] : null,
    inReplyTo,
  ].filter((value): value is string => !!value);

  for (const toAddr of toAddresses) {
    if (alreadyReceived.has(toAddr)) continue;
    const recipientIds = recipientIdsByAddress.get(toAddr) || [];
    const recipientAttachments: Record<string, unknown>[] = [];
    const uploadedPaths: string[] = [];

    for (const attachment of attachmentSources) {
      const paths: { owner_id: string; path: string }[] = [];
      if (attachment.bytes && recipientIds.length) {
        const safeName = attachment.filename.replace(/[^a-zA-Z0-9._-]/g, '_') || 'attachment';
        try {
          for (const ownerId of recipientIds) {
            const path = ownerId + '/' + crypto.randomUUID() + '-' + safeName;
            const { error: uploadError } = await sb.storage.from(PRIVATE_BUCKET).upload(path, attachment.bytes, {
              contentType: attachment.content_type,
              upsert: false,
            });
            if (uploadError) throw uploadError;
            paths.push({ owner_id: ownerId, path });
            uploadedPaths.push(path);
          }
        } catch (error) {
          if (paths.length) {
            const { error: cleanupError } = await sb.storage.from(PRIVATE_BUCKET).remove(paths.map(entry => entry.path));
            if (cleanupError) console.error('Could not clean up a partial inbound attachment upload:', cleanupError.message);
            paths.length = 0;
          }
          console.error('Inbound attachment could not be stored privately:', attachment.filename, error);
        }
      }
      recipientAttachments.push({
        filename: attachment.filename,
        content_type: attachment.content_type,
        size: attachment.size,
        content_id: attachment.content_id,
        content_disposition: attachment.content_disposition,
        storage_bucket: paths.length ? PRIVATE_BUCKET : null,
        storage_paths: paths,
        download_url: null,
      });
    }

    let threadKey = inReplyTo
      || (referencesHeader ? referencesHeader.trim().split(/\s+/).pop() : null)
      || messageId;
    if (referenceIds.length) {
      const { data: ancestors, error: ancestorError } = await sb.from('inbox_readable')
        .select('message_id,thread_key')
        .eq('owner_email', toAddr)
        .in('message_id', referenceIds)
        .limit(1);
      if (ancestorError) console.warn('Could not resolve inbound thread ancestry:', ancestorError.message);
      const ancestor = ancestors?.[0];
      if (ancestor?.thread_key || ancestor?.message_id) threadKey = ancestor.thread_key || ancestor.message_id;
    }

    const { data: savedMessage, error } = await sb.from('inbox').insert({
      owner_email: toAddr,
      direction: 'in',
      from_addr: fromAddr,
      to_addr: toAddr,
      subject,
      body_html: cleanBodyHtml,
      body_text: cleanBodyText,
      attachments: recipientAttachments,
      resend_id: emailId || null,
      read: false,
      status: 'sent',
      message_id: messageId,
      in_reply_to: inReplyTo,
      references_header: referencesHeader,
      thread_key: threadKey,
    }).select('id,owner_email_hash').single();

    if (error) {
      if (uploadedPaths.length) {
        const { error: cleanupError } = await sb.storage.from(PRIVATE_BUCKET).remove(uploadedPaths);
        if (cleanupError) console.error('Could not clean up attachments for a failed recipient insert:', cleanupError.message);
      }
      console.error('DB insert error for inbound recipient:', toAddr, error);
      return new Response('DB error', { status: 500 });
    }

    if (authentication && savedMessage?.id && savedMessage?.owner_email_hash) {
      const { error: authError } = await sb.from('mail_authentication').insert({
        inbox_id: savedMessage.id,
        owner_email_hash: savedMessage.owner_email_hash,
        ...authentication,
      });
      if (authError) console.error('Could not save receiving-provider authentication verdicts:', authError.message);
    }
  }
  return new Response('ok', { status: 200 });
});