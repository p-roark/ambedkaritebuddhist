'use client';

import { useEffect, useRef, useState } from 'react';
import {
  DECLARATIONS,
  LIMITS,
  checkPhotoFile,
  countWords,
  validateNomination,
  type DeclarationId,
  type NominationErrors,
  type NominationFieldName,
} from '@/lib/elections';
import type { ElectionPost } from './types';

type Props = {
  electionId: string;
  posts: ElectionPost[];
  fullName: string;
  email: string;
  onSubmitted: (result: { thankYouMessage: string; alreadySubmitted?: boolean }) => void;
};

const inputClass =
  'scroll-mt-28 w-full px-3 py-2.5 border rounded-xl text-base bg-white focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors';
const readOnlyClass = 'w-full px-3 py-2.5 border border-slate-200 rounded-xl text-base bg-slate-50 text-slate-600';

const FIELD_ORDER: NominationFieldName[] = ['postId', 'ballotName', 'phone', 'city', 'about', 'goals', 'photo', 'declarations'];

export function NominationForm({ electionId, posts, fullName, email, onSubmitted }: Props) {
  const [values, setValues] = useState({
    postId: posts.length === 1 ? posts[0].id : '',
    ballotName: fullName.slice(0, LIMITS.ballotNameChars),
    phone: '',
    city: '',
    about: '',
    goals: '',
  });
  const [declarations, setDeclarations] = useState<DeclarationId[]>([]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<NominationErrors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Guards against double clicks before React re-renders the disabled button
  const submittingRef = useRef(false);
  const errorSummaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!photo) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const setField = (field: keyof typeof values, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const toggleDeclaration = (id: DeclarationId, checked: boolean) => {
    setDeclarations((prev) => (checked ? [...prev, id] : prev.filter((d) => d !== id)));
    if (errors.declarations) setErrors((prev) => ({ ...prev, declarations: undefined }));
  };

  const choosePhoto = (file: File | null) => {
    setPhoto(file);
    const problem = file ? checkPhotoFile(file) : null;
    setErrors((prev) => ({ ...prev, photo: problem ?? undefined }));
  };

  const showErrors = (fieldErrors: NominationErrors, message: string) => {
    setErrors(fieldErrors);
    setFormError(message);
    requestAnimationFrame(() => errorSummaryRef.current?.focus());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const check = validateNomination({ ...values, declarations });
    const fieldErrors: NominationErrors = check.ok ? {} : { ...check.errors };
    const photoProblem = checkPhotoFile(photo);
    if (photoProblem) fieldErrors.photo = photoProblem;
    if (Object.keys(fieldErrors).length > 0) {
      showErrors(fieldErrors, 'Please fix the fields listed below.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setFormError('');
    try {
      const form = new FormData();
      form.append('electionId', electionId);
      for (const [key, value] of Object.entries(values)) form.append(key, value);
      declarations.forEach((d) => form.append('declarations', d));
      if (photo) form.append('photo', photo);

      const res = await fetch('/api/elections/nominations', { method: 'POST', body: form });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        fieldErrors?: NominationErrors;
        thankYouMessage?: string;
        alreadySubmitted?: boolean;
      };
      if (res.status === 409 && data.alreadySubmitted) {
        onSubmitted({ thankYouMessage: '', alreadySubmitted: true });
        return;
      }
      if (!res.ok) {
        showErrors(data.fieldErrors ?? {}, data.error ?? 'Your nomination could not be submitted. Please try again.');
        return;
      }
      onSubmitted({ thankYouMessage: data.thankYouMessage ?? '' });
    } catch {
      showErrors({}, 'Your nomination could not be sent. Please check your connection and try again.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const describedBy = (field: NominationFieldName, ...extra: string[]) =>
    [errors[field] ? `nom-${field}-error` : '', ...extra].filter(Boolean).join(' ') || undefined;
  const fieldProps = (field: NominationFieldName, ...extra: string[]) => ({
    id: `nom-${field}`,
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': describedBy(field, ...extra),
    'aria-required': true,
  });
  const border = (field: NominationFieldName) => (errors[field] ? 'border-red-500' : 'border-slate-300');
  const errorText = (field: NominationFieldName) =>
    errors[field] ? (
      <p id={`nom-${field}-error`} className="mt-1 text-sm text-red-700">
        {errors[field]}
      </p>
    ) : null;
  const label = (field: NominationFieldName, text: string) => (
    <label htmlFor={`nom-${field}`} className="mb-1 block text-sm font-medium text-slate-700">
      {text}
      <span className="text-red-700" aria-hidden="true"> *</span>
    </label>
  );

  const errorList = FIELD_ORDER.filter((f) => errors[f]);

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-8">
      {formError && (
        <div ref={errorSummaryRef} tabIndex={-1} role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 focus:outline-none focus:ring-2 focus:ring-red-400">
          <p className="font-semibold">{formError}</p>
          {errorList.length > 0 && (
            <ul className="mt-2 list-disc pl-5 space-y-1">
              {errorList.map((f) => (
                <li key={f}>
                  <a href={`#nom-${f === 'declarations' ? 'section-declarations' : f}`} className="underline">
                    {errors[f]}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <p className="text-sm text-text-medium">
        All fields are required (<span className="text-red-700">*</span>).
      </p>

      {/* Section 1 */}
      <section aria-labelledby="nom-section-details" className="space-y-4">
        <h2 id="nom-section-details" className="text-lg font-bold text-text-dark">
          1. Your details
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="nom-fullName" className="mb-1 block text-sm font-medium text-slate-700">
              Full name
            </label>
            <input id="nom-fullName" value={fullName} readOnly aria-describedby="nom-account-hint" className={readOnlyClass} />
          </div>
          <div>
            <label htmlFor="nom-email" className="mb-1 block text-sm font-medium text-slate-700">
              Email
            </label>
            <input id="nom-email" value={email} readOnly aria-describedby="nom-account-hint" className={readOnlyClass} />
          </div>
          <p id="nom-account-hint" className="md:col-span-2 -mt-2 text-sm text-text-medium">
            From your sign-in. To correct your name, update your profile first.
          </p>

          {posts.length > 1 ? (
            <fieldset className="md:col-span-2" aria-describedby={describedBy('postId')}>
              <legend id="nom-postId" tabIndex={-1} className="scroll-mt-28 mb-2 block text-sm font-medium text-slate-700">
                Position<span className="text-red-700" aria-hidden="true"> *</span>
              </legend>
              <div className="space-y-2">
                {posts.map((p) => (
                  <label key={p.id} className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 cursor-pointer has-[:checked]:border-primary-blue has-[:checked]:bg-blue-50">
                    <input
                      type="radio"
                      name="postId"
                      value={p.id}
                      checked={values.postId === p.id}
                      onChange={() => setField('postId', p.id)}
                      className="mt-1 h-5 w-5 text-primary-blue focus:ring-primary-blue"
                    />
                    <span>
                      <span className="font-semibold text-text-dark">{p.title}</span>
                      <span className="text-sm text-text-medium"> · {p.seats} seat{p.seats === 1 ? '' : 's'}</span>
                      {p.description && <span className="block text-sm text-text-medium">{p.description}</span>}
                    </span>
                  </label>
                ))}
              </div>
              {errorText('postId')}
            </fieldset>
          ) : null}

          <div className="md:col-span-2">
            {label('ballotName', 'Name as it should appear on the ballot')}
            <input
              {...fieldProps('ballotName', 'nom-ballotName-count')}
              autoComplete="name"
              maxLength={LIMITS.ballotNameChars}
              value={values.ballotName}
              onChange={(e) => setField('ballotName', e.target.value)}
              className={`${inputClass} ${border('ballotName')}`}
            />
            <p id="nom-ballotName-count" className="mt-1 text-sm text-text-medium">
              {values.ballotName.trim().length} of {LIMITS.ballotNameChars} characters
            </p>
            {errorText('ballotName')}
          </div>

          <div>
            {label('phone', 'Phone')}
            <input
              {...fieldProps('phone', 'nom-phone-hint')}
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              placeholder="416-555-0123"
              value={values.phone}
              onChange={(e) => setField('phone', e.target.value)}
              className={`${inputClass} ${border('phone')}`}
            />
            <p id="nom-phone-hint" className="mt-1 text-sm text-text-medium">
              Only the Election Commissioners will see this.
            </p>
            {errorText('phone')}
          </div>

          <div>
            {label('city', 'City or area')}
            <input
              {...fieldProps('city')}
              autoComplete="address-level2"
              maxLength={LIMITS.cityChars}
              value={values.city}
              onChange={(e) => setField('city', e.target.value)}
              className={`${inputClass} ${border('city')}`}
            />
            {errorText('city')}
          </div>
        </div>
      </section>

      {/* Section 2 */}
      <section aria-labelledby="nom-section-profile" className="space-y-4">
        <div>
          <h2 id="nom-section-profile" className="text-lg font-bold text-text-dark">
            2. Your profile
          </h2>
          <p className="text-sm text-text-medium">This can be shared with members if you are confirmed as a candidate.</p>
        </div>

        <WordLimitedTextarea
          field="about"
          labelText="About you"
          limit={LIMITS.aboutWords}
          value={values.about}
          onChange={(v) => setField('about', v)}
          error={errors.about}
          rows={6}
        />
        <WordLimitedTextarea
          field="goals"
          labelText="What you would like to work on for ABCC"
          limit={LIMITS.goalsWords}
          value={values.goals}
          onChange={(v) => setField('goals', v)}
          error={errors.goals}
          rows={5}
        />

        <div>
          {label('photo', 'Photo')}
          <p id="nom-photo-hint" className="mb-2 text-sm text-text-medium">
            A JPG or PNG under 5 MB, with a clear view of your face. It stays private until the Commissioners publish candidates.
          </p>
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            {photoPreview && !errors.photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file
              <img src={photoPreview} alt="Preview of your photo" className="h-32 w-32 rounded-xl object-cover border border-slate-200" />
            ) : (
              <div aria-hidden="true" className="h-32 w-32 rounded-xl border-2 border-dashed border-slate-300 flex items-center justify-center text-4xl text-slate-300">
                🪷
              </div>
            )}
            <input
              {...fieldProps('photo', 'nom-photo-hint')}
              type="file"
              accept="image/jpeg,image/png"
              onChange={(e) => choosePhoto(e.target.files?.[0] ?? null)}
              className="scroll-mt-28 block w-full text-base text-slate-700 file:mr-4 file:rounded-xl file:border-0 file:bg-primary-blue file:px-4 file:py-2.5 file:text-white file:font-semibold hover:file:bg-primary-blue/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-blue/40 rounded-xl"
            />
          </div>
          {errorText('photo')}
        </div>
      </section>

      {/* Section 3 */}
      <section aria-labelledby="nom-section-declarations" className="space-y-4">
        <h2 id="nom-section-declarations" tabIndex={-1} className="scroll-mt-28 text-lg font-bold text-text-dark focus:outline-none">
          3. Declarations
        </h2>
        {/* The heading sits above the box (like sections 1 and 2), so the shaded box holds only the checkboxes */}
        <fieldset aria-describedby={describedBy('declarations')} className={`m-0 min-w-0 rounded-2xl border p-4 sm:p-5 bg-background-light ${errors.declarations ? 'border-red-500' : 'border-slate-200'}`}>
          <legend id="nom-declarations-legend" tabIndex={-1} className="sr-only">
            Declarations
          </legend>
          <div className="space-y-3">
            {DECLARATIONS.map((d) => (
              <div key={d.id} className="flex items-start gap-3">
                <input
                  id={`nom-decl-${d.id}`}
                  type="checkbox"
                  checked={declarations.includes(d.id)}
                  onChange={(e) => toggleDeclaration(d.id, e.target.checked)}
                  aria-required="true"
                  className="mt-1 h-5 w-5 shrink-0 rounded border-slate-400 text-primary-blue focus:ring-primary-blue"
                />
                <label htmlFor={`nom-decl-${d.id}`} className="text-base text-text-dark">
                  {d.text}
                  <span className="text-red-700" aria-hidden="true"> *</span>
                </label>
              </div>
            ))}
          </div>
          {errorText('declarations')}
        </fieldset>
      </section>

      <div>
        <button
          type="submit"
          disabled={submitting}
          aria-disabled={submitting}
          className="w-full md:w-auto px-8 py-3 rounded-xl bg-primary-blue text-white text-base font-bold hover:bg-primary-blue/90 disabled:opacity-60 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-saffron transition-colors"
        >
          {submitting ? 'Submitting…' : 'Submit my nomination'}
        </button>
        {submitting && (
          <p role="status" className="mt-2 text-sm text-text-medium">
            Sending your nomination and photo. Please keep this page open.
          </p>
        )}
      </div>
    </form>
  );
}

function WordLimitedTextarea({
  field,
  labelText,
  limit,
  value,
  onChange,
  error,
  rows,
}: {
  field: 'about' | 'goals';
  labelText: string;
  limit: number;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  rows: number;
}) {
  const words = countWords(value);
  const over = words > limit;
  const countId = `nom-${field}-count`;
  const errorId = `nom-${field}-error`;
  return (
    <div>
      <label htmlFor={`nom-${field}`} className="mb-1 block text-sm font-medium text-slate-700">
        {labelText} <span className="font-normal text-text-medium">(up to {limit} words)</span>
        <span className="text-red-700" aria-hidden="true"> *</span>
      </label>
      <textarea
        id={`nom-${field}`}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-required="true"
        aria-invalid={error || over ? true : undefined}
        aria-describedby={[countId, error ? errorId : ''].filter(Boolean).join(' ')}
        className={`scroll-mt-28 w-full px-3 py-2.5 border rounded-xl text-base bg-white focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors ${
          error || over ? 'border-red-500' : 'border-slate-300'
        }`}
      />
      <p id={countId} className={`mt-1 text-sm ${over ? 'text-red-700 font-semibold' : 'text-text-medium'}`}>
        {words} of {limit} words{over ? ` — please remove ${words - limit}` : ''}
      </p>
      {/* Announced only when the limit is crossed, not on every keystroke */}
      <p className="sr-only" aria-live="polite">
        {over ? `${labelText} is over the ${limit}-word limit.` : ''}
      </p>
      {error && (
        <p id={errorId} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
