import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import {
  ALLOWED_TYPES_TEXT,
  ATTACHMENT_PREFIX,
  MAX_ATTACHMENTS_BYTES,
  attachmentTypeFor,
  bytesMatchName,
  cleanFileName,
  decodedSize,
  firstBytesOf,
  formatBytes,
  isMimeBase64,
} from '@/lib/email-attachments';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * POST /api/admin/member-emails/attachments?name=<file name>
 * Body: the file as MIME base64 text (encoded in the browser). Stores it
 * privately in R2 and returns { id, name, type, size } to send with the email.
 */
export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const name = cleanFileName(request.nextUrl.searchParams.get('name') ?? '');
  const type = attachmentTypeFor(name);
  if (!type) return NextResponse.json({ error: `“${name}” can’t be attached. Use a ${ALLOWED_TYPES_TEXT} file.` }, { status: 400 });

  const text = await request.text();
  if (!text || !isMimeBase64(text)) return NextResponse.json({ error: 'The file could not be read. Please try again.' }, { status: 400 });
  const size = decodedSize(text);
  if (size === 0) return NextResponse.json({ error: `“${name}” is empty.` }, { status: 400 });
  if (size > MAX_ATTACHMENTS_BYTES) {
    return NextResponse.json({ error: `Attachments can add up to ${formatBytes(MAX_ATTACHMENTS_BYTES)} in total.` }, { status: 400 });
  }
  if (!bytesMatchName(firstBytesOf(text), name)) {
    return NextResponse.json({ error: `“${name}” doesn’t look like a real ${name.split('.').pop()?.toUpperCase()} file.` }, { status: 400 });
  }

  const id = crypto.randomUUID();
  const { getEventImagesBucket } = await import('@/lib/r2');
  await getEventImagesBucket().put(`${ATTACHMENT_PREFIX}${id}`, text, {
    httpMetadata: { contentType: 'text/plain' },
    customMetadata: { name, type, size: String(size), uploadedBy: admin.email },
  });
  return NextResponse.json({ id, name, type, size }, { status: 201 });
}

/** DELETE /api/admin/member-emails/attachments?id=<id> — remove a file before sending. */
export async function DELETE(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const id = request.nextUrl.searchParams.get('id') ?? '';
  if (!UUID.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // Files on an email that has been created stay, so sending can resume or retry
  const { isAttachmentInUse } = await import('@/lib/member-emails-server');
  if (await isAttachmentInUse(id)) return NextResponse.json({ ok: true, kept: true });
  const { getEventImagesBucket } = await import('@/lib/r2');
  await getEventImagesBucket().delete(`${ATTACHMENT_PREFIX}${id}`);
  return NextResponse.json({ ok: true });
}
