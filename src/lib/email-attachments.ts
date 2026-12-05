/**
 * Attachments for emails to members (Dashboard → Email Members).
 *
 * The browser base64-encodes each file (wrapped at 76 characters, as email
 * needs) before upload, and the server stores that text in R2. Sending then
 * only joins text together, which keeps Worker CPU time low on the free plan.
 */

export const MAX_ATTACHMENTS = 3;
/** Total size of all attachments on one email (the original files). */
export const MAX_ATTACHMENTS_BYTES = 5 * 1024 * 1024;
export const ATTACHMENT_PREFIX = 'email-attachments/';

export type AttachmentKind = 'pdf' | 'jpeg' | 'png' | 'office' | 'office-legacy';

/** File types we accept, by extension. The first bytes are checked too. */
const ALLOWED: Record<string, { type: string; kind: AttachmentKind }> = {
  pdf: { type: 'application/pdf', kind: 'pdf' },
  jpg: { type: 'image/jpeg', kind: 'jpeg' },
  jpeg: { type: 'image/jpeg', kind: 'jpeg' },
  png: { type: 'image/png', kind: 'png' },
  docx: { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'office' },
  xlsx: { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'office' },
  pptx: { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', kind: 'office' },
  doc: { type: 'application/msword', kind: 'office-legacy' },
  xls: { type: 'application/vnd.ms-excel', kind: 'office-legacy' },
};

/** For the file picker's `accept` attribute. */
export const ATTACHMENT_ACCEPT = Object.keys(ALLOWED)
  .map((ext) => `.${ext}`)
  .join(',');

export const ALLOWED_TYPES_TEXT = 'PDF, JPG, PNG, Word, Excel or PowerPoint';

/** A stored attachment, as kept on the email record. */
export type EmailAttachment = { id: string; name: string; type: string; size: number };

export function extensionOf(name: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(name.trim());
  return match ? match[1].toLowerCase() : '';
}

/** Content type for a file name, or null when that kind of file isn't allowed. */
export function attachmentTypeFor(name: string): string | null {
  return ALLOWED[extensionOf(name)]?.type ?? null;
}

/** Whether the file's first bytes match its extension (so a renamed .exe can't pass as a PDF). */
export function bytesMatchName(firstBytes: Uint8Array, name: string): boolean {
  const kind = ALLOWED[extensionOf(name)]?.kind;
  const starts = (...sig: number[]) => sig.every((b, i) => firstBytes[i] === b);
  switch (kind) {
    case 'pdf':
      return starts(0x25, 0x50, 0x44, 0x46); // %PDF
    case 'jpeg':
      return starts(0xff, 0xd8, 0xff);
    case 'png':
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'office':
      return starts(0x50, 0x4b, 0x03, 0x04); // ZIP container
    case 'office-legacy':
      return starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
    default:
      return false;
  }
}

/** Keeps a file name readable but safe for email headers and storage. */
export function cleanFileName(name: string): string {
  const cleaned = name
    .replace(/[\\/]+/g, ' ')
    .replace(/[\u0000-\u001f\u007f"<>|?*:]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= 120) return cleaned || 'attachment';
  const ext = extensionOf(cleaned);
  return `${cleaned.slice(0, 110).trim()}${ext ? `.${ext}` : ''}`;
}

/** Plain-language size, e.g. "1.2 MB" or "350 KB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Checks one more file against the list already attached. Returns an error message or null. */
export function checkNewAttachment(file: { name: string; size: number }, current: Array<{ size: number }>): string | null {
  if (!attachmentTypeFor(file.name)) return `“${file.name}” can’t be attached. Use a ${ALLOWED_TYPES_TEXT} file.`;
  if (file.size === 0) return `“${file.name}” is empty.`;
  if (current.length >= MAX_ATTACHMENTS) return `You can attach up to ${MAX_ATTACHMENTS} files.`;
  const total = current.reduce((sum, a) => sum + a.size, 0) + file.size;
  if (total > MAX_ATTACHMENTS_BYTES)
    return `Attachments can add up to ${formatBytes(MAX_ATTACHMENTS_BYTES)} in total. “${file.name}” would make it ${formatBytes(total)}.`;
  return null;
}

/** Base64 for email: standard alphabet, lines of 76 characters joined by CRLF. */
export function toMimeBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  const b64 = btoa(binary);
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += 76) lines.push(b64.slice(i, i + 76));
  return lines.join('\r\n');
}

/** Decodes the first few bytes of MIME base64 text (to check the file type). */
export function firstBytesOf(mimeBase64: string, count = 8): Uint8Array {
  const head = mimeBase64.replace(/[\r\n]/g, '').slice(0, Math.ceil(count / 3) * 4);
  try {
    return Uint8Array.from(atob(head), (c) => c.charCodeAt(0)).slice(0, count);
  } catch {
    return new Uint8Array();
  }
}

/** Original file size from MIME base64 text. */
export function decodedSize(mimeBase64: string): number {
  const b64 = mimeBase64.replace(/[\r\n]/g, '');
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, (b64.length / 4) * 3 - padding);
}

/** Valid MIME base64 text (letters, digits, + / =, CRLF line breaks). */
export function isMimeBase64(text: string): boolean {
  return /^[A-Za-z0-9+/=\r\n]+$/.test(text) && text.replace(/[\r\n]/g, '').length % 4 === 0;
}

/** Reads the email record's attachment list. */
export function parseAttachments(raw: string | null | undefined): EmailAttachment[] {
  try {
    const parsed = JSON.parse(raw || '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (a): a is EmailAttachment =>
        Boolean(a) && typeof a.id === 'string' && typeof a.name === 'string' && typeof a.type === 'string' && typeof a.size === 'number',
    );
  } catch {
    return [];
  }
}
