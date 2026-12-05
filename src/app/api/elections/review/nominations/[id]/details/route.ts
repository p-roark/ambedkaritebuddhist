import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { electionPosts, elections, nominations } from '@/db/schema';
import { requireFeature } from '@/lib/feature-flags-server';
import {
  COMMISSIONER_EDITABLE_FIELDS as EDITABLE_FIELDS,
  DECLARATIONS,
  MAX_EDIT_REASON as MAX_REASON,
  checkPhotoBytes,
  validateNomination,
  type CommissionerEditableField as EditableField,
  type NominationErrors,
} from '@/lib/elections';
import { requireCommissioner, writeElectionLog } from '@/lib/elections-server';
import { getEventImagesBucket } from '@/lib/r2';

export const dynamic = 'force-dynamic';

const fieldErrors = (errors: NominationErrors & { reason?: string }) =>
  NextResponse.json({ error: 'Please fix the highlighted fields.', fieldErrors: errors }, { status: 400 });

/**
 * Commissioners: correct a candidate's details (multipart form), e.g. a typo
 * in the ballot name, a shorter profile, or a replacement photo the candidate
 * sent in. A reason is required; every change is logged with before and after
 * values. The old photo is kept in storage for the record.
 */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = await requireFeature('elections');
  if (blocked) return blocked;
  const commissioner = await requireCommissioner();
  if (!commissioner.ok) return commissioner.response;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'The form could not be read. Please try again.' }, { status: 400 });
  }

  const { id } = await params;
  const db = getDb();
  const existing = await db
    .select()
    .from(nominations)
    .where(eq(nominations.id, id))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (!existing) return NextResponse.json({ error: 'Nomination not found.' }, { status: 404 });

  const election = await db
    .select({ status: elections.status })
    .from(elections)
    .where(eq(elections.id, existing.electionId))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (!election || election.status === 'completed' || election.status === 'archived') {
    return NextResponse.json(
      { error: 'This election is complete. An admin must reopen it before candidate details can be changed.' },
      { status: 403 },
    );
  }

  // Same rules as the nomination form; declarations were confirmed by the candidate and are not edited here
  const check = validateNomination({
    postId: form.get('postId'),
    ballotName: form.get('ballotName'),
    phone: form.get('phone'),
    city: form.get('city'),
    about: form.get('about'),
    goals: form.get('goals'),
    declarations: DECLARATIONS.map((d) => d.id),
  });
  const errors: NominationErrors & { reason?: string } = check.ok ? {} : { ...check.errors };

  const reason = String(form.get('reason') ?? '').trim();
  if (!reason) errors.reason = 'Say why the details are being changed. This is kept in the history.';
  else if (reason.length > MAX_REASON) errors.reason = `Keep the reason under ${MAX_REASON} characters.`;

  if (check.ok && check.value.postId !== existing.postId) {
    const post = await db
      .select({ id: electionPosts.id })
      .from(electionPosts)
      .where(and(eq(electionPosts.id, check.value.postId), eq(electionPosts.electionId, existing.electionId)))
      .limit(1)
      .then((rows) => rows[0] ?? null);
    if (!post) errors.postId = 'Choose one of this election’s positions.';
  }

  const photo = form.get('photo');
  let photoBytes: Uint8Array | null = null;
  let photoCheck: ReturnType<typeof checkPhotoBytes> | null = null;
  if (photo instanceof File && photo.size > 0) {
    photoBytes = new Uint8Array(await photo.arrayBuffer());
    photoCheck = checkPhotoBytes(photoBytes);
    if (!photoCheck.ok) errors.photo = photoCheck.error;
  }

  if (!check.ok || Object.keys(errors).length > 0) return fieldErrors(errors);

  const changes: Partial<Record<EditableField, { from: string; to: string }>> = {};
  for (const field of EDITABLE_FIELDS) {
    if (check.value[field] !== existing[field]) changes[field] = { from: existing[field], to: check.value[field] };
  }
  if (Object.keys(changes).length === 0 && !photoBytes) {
    return NextResponse.json({ ok: true, changed: false });
  }

  const now = new Date().toISOString();
  const update: Partial<typeof nominations.$inferInsert> = { updatedAt: now };
  for (const field of EDITABLE_FIELDS) if (changes[field]) update[field] = check.value[field];

  let photoChange: { fromKey: string; toKey: string; bytes: number } | null = null;
  const bucket = getEventImagesBucket();
  if (photoBytes && photoCheck?.ok) {
    // New key each time, so the earlier photo stays available for the record
    const newKey = `nominations/${existing.electionId}/${id}-${Date.now()}.${photoCheck.extension}`;
    await bucket.put(newKey, photoBytes, { httpMetadata: { contentType: photoCheck.type } });
    update.photoKey = newKey;
    update.photoContentType = photoCheck.type;
    photoChange = { fromKey: existing.photoKey, toKey: newKey, bytes: photoBytes.length };
  }

  try {
    await db.update(nominations).set(update).where(eq(nominations.id, id));
  } catch (error) {
    if (photoChange) await bucket.delete(photoChange.toKey).catch(() => {});
    throw error;
  }

  await writeElectionLog(db, request, {
    electionId: existing.electionId,
    nominationId: id,
    action: 'details_edited',
    actorEmail: commissioner.email,
    actorRole: 'commissioner',
    details: { reason, changes, ...(photoChange ? { photo: photoChange } : {}) },
  });

  return NextResponse.json({ ok: true, changed: true });
}
