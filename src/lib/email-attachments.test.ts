import { describe, expect, it } from 'vitest';
import {
  MAX_ATTACHMENTS_BYTES,
  attachmentTypeFor,
  bytesMatchName,
  checkNewAttachment,
  cleanFileName,
  decodedSize,
  firstBytesOf,
  isMimeBase64,
  parseAttachments,
  toMimeBase64,
} from './email-attachments';

describe('email attachments', () => {
  it('allows PDF, images and Office files only', () => {
    expect(attachmentTypeFor('Notice.PDF')).toBe('application/pdf');
    expect(attachmentTypeFor('budget.xlsx')).toContain('spreadsheetml');
    expect(attachmentTypeFor('run.exe')).toBeNull();
    expect(attachmentTypeFor('no-extension')).toBeNull();
  });

  it('checks the first bytes match the extension', () => {
    expect(bytesMatchName(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'a.pdf')).toBe(true);
    expect(bytesMatchName(new Uint8Array([0x4d, 0x5a, 0, 0]), 'a.pdf')).toBe(false);
    expect(bytesMatchName(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), 'a.docx')).toBe(true);
  });

  it('encodes base64 in 76-character lines and reads it back', () => {
    const bytes = new Uint8Array(500).map((_, i) => i % 256);
    const text = toMimeBase64(bytes);
    expect(text.split('\r\n').every((line) => line.length <= 76)).toBe(true);
    expect(isMimeBase64(text)).toBe(true);
    expect(decodedSize(text)).toBe(500);
    expect([...firstBytesOf(text, 4)]).toEqual([0, 1, 2, 3]);
    expect(Buffer.from(text.replace(/\r\n/g, ''), 'base64')).toEqual(Buffer.from(bytes));
    expect(isMimeBase64('not base64!')).toBe(false);
  });

  it('enforces the number of files and total size', () => {
    expect(checkNewAttachment({ name: 'a.pdf', size: 1000 }, [])).toBeNull();
    expect(checkNewAttachment({ name: 'a.pdf', size: 1000 }, [{ size: 1 }, { size: 1 }, { size: 1 }])).toMatch(/up to 3/);
    expect(checkNewAttachment({ name: 'a.pdf', size: MAX_ATTACHMENTS_BYTES }, [{ size: 1 }])).toMatch(/in total/);
    expect(checkNewAttachment({ name: 'a.zip', size: 10 }, [])).toMatch(/can’t be attached/);
  });

  it('cleans file names and reads stored lists safely', () => {
    expect(cleanFileName('../evil\r\n"name".pdf')).toBe('.. evilname.pdf');
    expect(cleanFileName(`${'x'.repeat(200)}.pdf`)).toMatch(/^x{110}\.pdf$/);
    expect(parseAttachments('not json')).toEqual([]);
    expect(parseAttachments('[{"id":"1","name":"a.pdf","type":"application/pdf","size":3},{"bad":true}]')).toHaveLength(1);
  });
});
