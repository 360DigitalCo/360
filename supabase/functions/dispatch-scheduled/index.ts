import { createClient } from 'jsr:@supabase/supabase-js@2';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const PRIVATE_BUCKET = 'mail-attachments-private';
const MAX_ATTACHMENT_BYTES = 24 * 1024 * 1024;

type AttachmentMeta = {
  filename: string;
  content_type: string;
  size: number;
  content_id?: string | null;
  content_disposition?: string | null;
  storage_bucket?: string | null;
  storage_paths?: { owner_id: string; path: string }[];
  download_url?: string | null;
  content?: string;
};

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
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

function toBase64(bytes: Uint8Array) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(bytes.length, offset + chunkSize)));
  }
  return btoa(binary);
}

async function loadAttachmentBytes(
  sbAdmin: ReturnType<typeof createClient>,
  attachment: AttachmentMeta,
  senderUserId: string | null,
): Promise<Uint8Array> {
  if (typeof attachment.content === 'string' && attachment.content) {
    const bytes = Uint8Array.from(atob(attachment.content), char => char.charCodeAt(0));
    if (bytes.byteLength > MAX_ATTACHMENT_BYTES) throw new Error('A scheduled attachment exceeds the 24 MB limit.');
    return bytes;
  }
  const paths = Array.isArray(attachment.storage_paths) ? attachment.storage_paths : [];
  const match = paths.find(item => item && item.owner_id === senderUserId && typeof item.path === 'string');
  if (match && attachment.storage_bucket === PRIVATE_BUCKET) {
    const { data, error } = await sbAdmin.storage.from(PRIVATE_BUCKET).download(match.path);
    if (error || !data) throw new Error('A scheduled attachment could not be retrieved: ' + (error?.message || 'File missing'));
    const bytes = new Uint8Array(await data.arrayBuffer());
    if (bytes.byteLength > MAX_ATTACHMENT_BYTES) throw new Error('A scheduled attachment exceeds the 24 MB limit.');
    return bytes;
  }

  // Preserve older scheduled messages whose attachment metadata points at
  // the previous public mail-attachments bucket.
  if (typeof attachment.download_url === 'string' && attachment.download_url) {
    const url = new URL(attachment.download_url);
    const projectOrigin = new URL(Deno.env.get('SUPABASE_URL')!).origin;
    if (url.protocol !== 'https:' || url.origin !== projectOrigin
      || !url.pathname.startsWith('/storage/v1/object/public/mail-attachments/')) {
      throw new Error('A scheduled attachment has an untrusted legacy download URL.');
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error('A legacy scheduled attachment could not be retrieved: ' + response.status);
    const declaredSize = Number(response.headers.get('content-length') || 0);
    if (declaredSize > MAX_ATTACHMENT_BYTES) throw new Error('A scheduled attachment exceeds the 24 MB limit.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_ATTACHMENT_BYTES) throw new Error('A scheduled attachment exceeds the 24 MB limit.');
    return bytes;
  }
  throw new Error('A scheduled attachment is unavailable. It was not sent.');
}

async function uploadPrivateAttachments(
  sbAdmin: ReturnType<typeof createClient>,
  attachments: { meta: AttachmentMeta; bytes: Uint8Array }[],
  ownerIds: string[],
): Promise<AttachmentMeta[]> {
  const created: string[] = [];
  try {
    const result: AttachmentMeta[] = [];
    for (const attachment of attachments) {
      const filename = String(attachment.meta.filename || 'attachment').replace(/[^a-zA-Z0-9._-]/g, '_');
      const paths: { owner_id: string; path: string }[] = [];
      for (const ownerId of ownerIds) {
        const path = ownerId + '/' + crypto.randomUUID() + '-' + filename;
        const { error } = await sbAdmin.storage.from(PRIVATE_BUCKET).upload(path, attachment.bytes, {
          contentType: attachment.meta.content_type || 'application/octet-stream',
          upsert: false,
        });
        if (error) throw error;
        paths.push({ owner_id: ownerId, path });
        created.push(path);
      }
      result.push({
        filename: attachment.meta.filename || 'attachment',
        content_type: attachment.meta.content_type || 'application/octet-stream',
        size: attachment.bytes.byteLength,
        content_id: attachment.meta.content_id || null,
        content_disposition: attachment.meta.content_disposition || 'attachment',
        storage_bucket: PRIVATE_BUCKET,
        storage_paths: paths,
        download_url: null,
      });
    }
    return result;
  } catch (error) {
    if (created.length) await sbAdmin.storage.from(PRIVATE_BUCKET).remove(created);
    throw error;
  }
}

async function existingRecipientCopy(
  sbAdmin: ReturnType<typeof createClient>,
  recipient: string,
  requestId: string | null,
) {
  if (!requestId) return false;
  const { data, error } = await sbAdmin.from('inbox_readable')
    .select('id')
    .eq('owner_email', recipient)
    .eq('client_request_id', requestId)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return respond({ error: 'Method not allowed' }, 405);

  const sbAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const suppliedSecret = req.headers.get('x-cron-secret') || '';
  if (!suppliedSecret) return respond({ error: 'Unauthorized' }, 401);
  const { data: expectedSecret, error: secretError } = await sbAdmin.rpc('get_dispatch_cron_secret');
  if (secretError || typeof expectedSecret !== 'string' || !constantTimeEqual(suppliedSecret, expectedSecret)) {
    return respond({ error: 'Unauthorized' }, 401);
  }

  const expiredLease = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { error: leaseError } = await sbAdmin.from('inbox')
    .update({ status: 'scheduled', processing_started_at: null })
    .eq('status', 'processing')
    .lt('processing_started_at', expiredLease);
  if (leaseError) console.error('Could not recover expired scheduled-mail leases:', leaseError.message);

  const { data: due, error } = await sbAdmin.from('inbox_readable')
    .select('id,owner_email,from_addr,to_addr,subject,body_html,body_text,attachments,scheduled_at,expires_at,self_destruct,client_request_id,sender_user_id,message_id,in_reply_to,references_header,thread_key')
    .eq('status', 'scheduled')
    .eq('direction', 'out')
    .lte('scheduled_at', new Date().toISOString())
    .order('scheduled_at', { ascending: true })
    .limit(100);

  if (error) {
    console.error('Failed to query scheduled mail:', error.message);
    return respond({ error: 'Scheduled mail could not be loaded.' }, 500);
  }

  let dispatched = 0;
  let failed = 0;
  let skipped = 0;

  for (const candidate of due || []) {
    const { data: claimed, error: claimError } = await sbAdmin.from('inbox')
      .update({ status: 'processing', processing_started_at: new Date().toISOString() })
      .eq('id', candidate.id)
      .eq('status', 'scheduled')
      .select('id')
      .maybeSingle();
    if (claimError) {
      console.error('Could not claim scheduled message:', candidate.id, claimError.message);
      failed++;
      continue;
    }
    if (!claimed) {
      skipped++;
      continue;
    }

    let pendingRecipientAttachments: AttachmentMeta[] = [];
    let providerAccepted = false;
    let providerResendId: string | null = null;
    try {
      const toAddr = String(candidate.to_addr || '').toLowerCase().trim();
      const isInternal = toAddr.endsWith('@360-search.com') || toAddr.endsWith('@mail.360-search.com');
      const senderUserId = candidate.sender_user_id ? String(candidate.sender_user_id) : null;
      const storedAttachments = Array.isArray(candidate.attachments) ? candidate.attachments as AttachmentMeta[] : [];
      const resolvedAttachments: { meta: AttachmentMeta; bytes: Uint8Array }[] = [];
      for (const attachment of storedAttachments) {
        const bytes = await loadAttachmentBytes(sbAdmin, attachment, senderUserId);
        resolvedAttachments.push({ meta: attachment, bytes });
      }

      if (isInternal) {
        const { data: recipientProfiles, error: profileError } = await sbAdmin
          .from('profiles').select('id').eq('mail_address', toAddr);
        if (profileError) throw profileError;
        const recipientIds = [...new Set((recipientProfiles || []).map((profile: { id: string }) => profile.id))];
        if (!recipientIds.length) throw new Error('The internal recipient address is no longer assigned to an account.');

        const alreadyDelivered = await existingRecipientCopy(sbAdmin, toAddr, candidate.client_request_id);
        if (!alreadyDelivered) {
          const recipientAttachments = await uploadPrivateAttachments(sbAdmin, resolvedAttachments, recipientIds);
          pendingRecipientAttachments = recipientAttachments;
          const messageId = candidate.message_id || '<' + crypto.randomUUID() + '@360-search.com>';
          const threadKey = candidate.thread_key || candidate.in_reply_to || candidate.references_header || messageId;
          const { error: insertError } = await sbAdmin.from('inbox').insert({
            owner_email: toAddr,
            sender_user_id: senderUserId,
            client_request_id: candidate.client_request_id || null,
            direction: 'in',
            from_addr: candidate.from_addr,
            to_addr: toAddr,
            subject: candidate.subject,
            body_html: candidate.body_html,
            body_text: candidate.body_text,
            attachments: recipientAttachments,
            resend_id: null,
            read: false,
            status: 'sent',
            expires_at: candidate.expires_at,
            self_destruct: candidate.self_destruct,
            message_id: messageId,
            in_reply_to: candidate.in_reply_to,
            references_header: candidate.references_header,
            thread_key: threadKey,
          });
          if (insertError) throw insertError;
          pendingRecipientAttachments = [];
        }
      } else {
        if (!RESEND_API_KEY) throw new Error('Email delivery is not configured.');
        const resendAttachments = resolvedAttachments.map(item => ({
          filename: item.meta.filename,
          content: toBase64(item.bytes),
          content_type: item.meta.content_type || 'application/octet-stream',
          content_id: item.meta.content_id || undefined,
          content_disposition: item.meta.content_disposition || undefined,
        }));
        const headers: Record<string, string> = {};
        if (candidate.in_reply_to && !/[\r\n]/.test(candidate.in_reply_to)) headers['In-Reply-To'] = candidate.in_reply_to;
        if (candidate.references_header && !/[\r\n]/.test(candidate.references_header)) headers['References'] = candidate.references_header;
        const idempotencyKey = '360mail-scheduled-' + candidate.id;
        const resendRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + RESEND_API_KEY,
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({
            from: candidate.from_addr,
            to: [toAddr],
            subject: candidate.subject,
            html: candidate.body_html || undefined,
            text: candidate.body_text || '',
            headers: Object.keys(headers).length ? headers : undefined,
            attachments: resendAttachments.length ? resendAttachments : undefined,
          }),
        });
        const resendBody = await resendRes.json() as Record<string, unknown>;
        if (!resendRes.ok) throw new Error(String(resendBody.message || resendBody.error || 'Provider rejected the scheduled message.'));
        const resendId = typeof resendBody.id === 'string' ? resendBody.id : null;
        providerAccepted = true;
        providerResendId = resendId;
        const { error: updateError } = await sbAdmin.from('inbox').update({
          status: 'sent',
          resend_id: resendId,
          processing_started_at: null,
        }).eq('id', candidate.id);
        if (updateError) throw updateError;
        dispatched++;
        continue;
      }

      const { error: updateError } = await sbAdmin.from('inbox')
        .update({ status: 'sent', attachments: storedAttachments, processing_started_at: null })
        .eq('id', candidate.id);
      if (updateError) throw updateError;
      dispatched++;
    } catch (error) {
      console.error('Scheduled delivery failed:', candidate.id, error);
      const pendingPaths = pendingRecipientAttachments.flatMap(item =>
        (Array.isArray(item.storage_paths) ? item.storage_paths : []).map(entry => entry.path)
      );
      if (pendingPaths.length) {
        const { error: cleanupError } = await sbAdmin.storage.from(PRIVATE_BUCKET).remove(pendingPaths);
        if (cleanupError) console.error('Could not clean up recipient attachment copies:', candidate.id, cleanupError.message);
      }

      // Once Resend accepted an external message, do not put it back in the queue.
      // The provider may already have delivered it even if saving our Sent copy failed.
      const recovery = providerAccepted
        ? { status: 'sent', resend_id: providerResendId, processing_started_at: null }
        : { status: 'scheduled', processing_started_at: null };
      const { error: resetError } = await sbAdmin.from('inbox')
        .update(recovery)
        .eq('id', candidate.id)
        .eq('status', 'processing');
      if (resetError) console.error('Could not finalize the scheduled message state:', candidate.id, resetError.message);
      failed++;
    }
  }

  return respond({ dispatched, failed, skipped });
});
