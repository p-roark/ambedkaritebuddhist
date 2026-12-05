'use client';

import { useRef, useState } from 'react';
import {
  ALLOWED_TYPES_TEXT,
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENTS_BYTES,
  checkNewAttachment,
  formatBytes,
  toMimeBase64,
  type EmailAttachment,
} from '@/lib/email-attachments';

interface AttachmentPickerProps {
  attachments: EmailAttachment[];
  onChange: (attachments: EmailAttachment[]) => void;
  disabled?: boolean;
}

/** Files attached to the email: pick, upload (encoded in the browser), list and remove. */
export function AttachmentPicker({ attachments, onChange, disabled }: AttachmentPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [error, setError] = useState('');

  const addFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    let current = attachments;
    for (const file of Array.from(files)) {
      const problem = checkNewAttachment(file, current);
      if (problem) {
        setError(problem);
        break;
      }
      setUploading(file.name);
      try {
        const text = toMimeBase64(new Uint8Array(await file.arrayBuffer()));
        const res = await fetch(`/api/admin/member-emails/attachments?name=${encodeURIComponent(file.name)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: text,
        });
        const data = (await res.json().catch(() => ({}))) as Partial<EmailAttachment> & { error?: string };
        if (!res.ok || !data.id) {
          setError(data.error ?? `“${file.name}” could not be attached. Please try again.`);
          break;
        }
        current = [...current, { id: data.id, name: data.name ?? file.name, type: data.type ?? '', size: data.size ?? file.size }];
        onChange(current);
      } catch {
        setError(`“${file.name}” could not be attached. Check your connection and try again.`);
        break;
      } finally {
        setUploading(null);
      }
    }
  };

  const remove = (attachment: EmailAttachment) => {
    onChange(attachments.filter((a) => a.id !== attachment.id));
    // Free the storage; files already used by a created email are kept by the server
    void fetch(`/api/admin/member-emails/attachments?id=${encodeURIComponent(attachment.id)}`, { method: 'DELETE' }).catch(() => {});
  };

  const total = attachments.reduce((sum, a) => sum + a.size, 0);
  const full = attachments.length >= MAX_ATTACHMENTS;

  return (
    <div className="space-y-2">
      <p className="block text-sm font-medium text-gray-700" id="attach-label">
        Attachments <span className="font-normal text-gray-500">(optional)</span>
      </p>
      <p id="attach-help" className="text-xs text-gray-500">
        Up to {MAX_ATTACHMENTS} files, {formatBytes(MAX_ATTACHMENTS_BYTES)} in total: {ALLOWED_TYPES_TEXT}. Every member gets the files with their copy.
      </p>

      {attachments.length > 0 && (
        <ul aria-labelledby="attach-label" className="space-y-1">
          {attachments.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
              <span className="min-w-0 break-words">
                <span aria-hidden="true">📎 </span>
                {a.name} <span className="text-gray-500">· {formatBytes(a.size)}</span>
              </span>
              <button
                type="button"
                onClick={() => remove(a)}
                disabled={disabled}
                aria-label={`Remove ${a.name}`}
                className="shrink-0 rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                Remove
              </button>
            </li>
          ))}
          <li className="text-xs text-gray-500">
            {formatBytes(total)} of {formatBytes(MAX_ATTACHMENTS_BYTES)} used
          </li>
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || full || uploading !== null}
          aria-describedby="attach-help"
          className="px-4 py-2 text-sm font-medium rounded-md bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <span aria-hidden="true">📎 </span>
          {attachments.length > 0 ? 'Attach another file' : 'Attach files'}
        </button>
        {uploading && (
          <p role="status" className="text-sm text-gray-600">
            Attaching {uploading}…
          </p>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ATTACHMENT_ACCEPT}
        tabIndex={-1}
        aria-hidden="true"
        className="hidden"
        onChange={(e) => {
          void addFiles(e.target.files);
          e.target.value = '';
        }}
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
