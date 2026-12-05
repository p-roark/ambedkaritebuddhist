'use client';

import { useEffect, useState } from 'react';
import { LIMITS, MAX_EDIT_REASON, checkPhotoFile, countWords, type NominationErrors } from '@/lib/elections';

export type EditableNomination = {
  id: string;
  postId: string;
  ballotName: string;
  phone: string;
  city: string;
  about: string;
  goals: string;
  photoUrl: string;
};

type Props = {
  nomination: EditableNomination;
  posts: Array<{ id: string; title: string }>;
  onSaved: () => Promise<unknown>;
  onCancel: () => void;
};

type Errors = NominationErrors & { reason?: string };

const inputClass =
  'w-full px-3 py-2.5 border rounded-xl text-base bg-white focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue';
const buttonClass =
  'inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-sm font-semibold border transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-saffron';

/** Human names for the fields, used in this form and in the history. */
export const EDIT_FIELD_LABELS: Record<string, string> = {
  postId: 'Position',
  ballotName: 'Name on the ballot',
  phone: 'Phone',
  city: 'City or area',
  about: 'About',
  goals: 'What they would like to work on',
  photo: 'Photo',
};

/**
 * Election Commissioners: correct a candidate's details. Uses the same rules
 * as the nomination form, and asks for a reason that goes into the history.
 */
export function EditNominationForm({ nomination, posts, onSaved, onCancel }: Props) {
  const [values, setValues] = useState({
    postId: nomination.postId,
    ballotName: nomination.ballotName,
    phone: nomination.phone,
    city: nomination.city,
    about: nomination.about,
    goals: nomination.goals,
    reason: '',
  });
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!photo) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const set = (field: keyof typeof values, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field as keyof Errors]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const fieldProps = (field: keyof Errors) => ({
    id: `edit-${field}`,
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `edit-${field}-error` : undefined,
    className: `${inputClass} ${errors[field] ? 'border-red-500' : 'border-slate-300'}`,
  });
  const label = (field: keyof Errors, text: string, extra?: string) => (
    <label htmlFor={`edit-${field}`} className="mb-1 block text-sm font-medium text-slate-700">
      {text}
      {extra && <span className="font-normal text-text-medium"> {extra}</span>}
    </label>
  );
  const errorText = (field: keyof Errors) =>
    errors[field] ? (
      <p id={`edit-${field}-error`} className="mt-1 text-sm text-red-700">
        {errors[field]}
      </p>
    ) : null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!values.reason.trim()) {
      setErrors((prev) => ({ ...prev, reason: 'Say why the details are being changed. This is kept in the history.' }));
      setMessage('Please fix the highlighted fields.');
      return;
    }
    setSaving(true);
    setMessage('');
    const form = new FormData();
    for (const [key, value] of Object.entries(values)) form.append(key, value);
    if (photo) form.append('photo', photo);
    try {
      const res = await fetch(`/api/elections/review/nominations/${encodeURIComponent(nomination.id)}/details`, {
        method: 'PUT',
        body: form,
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; fieldErrors?: Errors; changed?: boolean };
      if (!res.ok) {
        setErrors(body.fieldErrors ?? {});
        setMessage(body.error ?? 'Could not save. Please try again.');
        return;
      }
      if (!body.changed) {
        setMessage('Nothing was changed.');
        return;
      }
      await onSaved();
    } catch {
      setMessage('Could not save. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const aboutWords = countWords(values.about);
  const goalsWords = countWords(values.goals);

  return (
    <form onSubmit={save} noValidate className="mt-6 space-y-4 rounded-xl border-2 border-primary-saffron/60 bg-amber-50/40 p-4">
      <div>
        <h3 className="text-lg font-bold text-text-dark">Edit candidate details</h3>
        <p className="text-sm text-text-medium">
          The same limits as the nomination form apply. Name and email come from the member’s account and can’t be changed here.
        </p>
      </div>

      {posts.length > 1 && (
        <div>
          {label('postId', 'Position')}
          <select {...fieldProps('postId')} value={values.postId} onChange={(e) => set('postId', e.target.value)}>
            {posts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          {errorText('postId')}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          {label('ballotName', 'Name on the ballot', `(up to ${LIMITS.ballotNameChars} characters)`)}
          <input {...fieldProps('ballotName')} maxLength={LIMITS.ballotNameChars} value={values.ballotName} onChange={(e) => set('ballotName', e.target.value)} />
          {errorText('ballotName')}
        </div>
        <div>
          {label('phone', 'Phone')}
          <input {...fieldProps('phone')} type="tel" autoComplete="off" value={values.phone} onChange={(e) => set('phone', e.target.value)} />
          {errorText('phone')}
        </div>
        <div>
          {label('city', 'City or area')}
          <input {...fieldProps('city')} value={values.city} onChange={(e) => set('city', e.target.value)} />
          {errorText('city')}
        </div>
      </div>

      <div>
        {label('about', 'About', `(up to ${LIMITS.aboutWords} words)`)}
        <textarea {...fieldProps('about')} rows={5} value={values.about} onChange={(e) => set('about', e.target.value)} />
        <p className={`mt-1 text-sm ${aboutWords > LIMITS.aboutWords ? 'text-red-700' : 'text-text-medium'}`}>
          {aboutWords} of {LIMITS.aboutWords} words
        </p>
        {errorText('about')}
      </div>

      <div>
        {label('goals', 'What they would like to work on for ABCC', `(up to ${LIMITS.goalsWords} words)`)}
        <textarea {...fieldProps('goals')} rows={4} value={values.goals} onChange={(e) => set('goals', e.target.value)} />
        <p className={`mt-1 text-sm ${goalsWords > LIMITS.goalsWords ? 'text-red-700' : 'text-text-medium'}`}>
          {goalsWords} of {LIMITS.goalsWords} words
        </p>
        {errorText('goals')}
      </div>

      <div>
        {label('photo', 'Replace photo', '(optional, JPG or PNG under 5 MB; the old photo is kept for the record)')}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- current or newly chosen photo */}
          <img
            src={photoPreview ?? nomination.photoUrl}
            alt={photoPreview ? 'New photo' : 'Current photo'}
            className="h-24 w-24 rounded-xl border border-slate-200 object-cover"
          />
          <input
            id="edit-photo"
            type="file"
            accept="image/jpeg,image/png"
            aria-invalid={errors.photo ? true : undefined}
            aria-describedby={errors.photo ? 'edit-photo-error' : undefined}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              setPhoto(file);
              setErrors((prev) => ({ ...prev, photo: file ? (checkPhotoFile(file) ?? undefined) : undefined }));
            }}
            className="block w-full text-base text-slate-700 file:mr-4 file:rounded-xl file:border-0 file:bg-primary-blue file:px-4 file:py-2.5 file:font-semibold file:text-white"
          />
        </div>
        {errorText('photo')}
      </div>

      <div>
        {label('reason', 'Reason for the change', '(required, kept in the history)')}
        <textarea
          {...fieldProps('reason')}
          rows={2}
          maxLength={MAX_EDIT_REASON}
          placeholder="For example: Candidate asked by email to fix a spelling mistake in their name."
          value={values.reason}
          onChange={(e) => set('reason', e.target.value)}
        />
        {errorText('reason')}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className={`${buttonClass} border-primary-blue bg-primary-blue text-white hover:bg-primary-blue/90 disabled:opacity-60`}>
          {saving ? 'Saving…' : 'Save changes'}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className={`${buttonClass} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
          Cancel
        </button>
        {message && (
          <p role="status" className="text-sm text-text-dark">
            {message}
          </p>
        )}
      </div>
    </form>
  );
}
