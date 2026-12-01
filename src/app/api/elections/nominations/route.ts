import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { electionPosts, elections, nominations, users } from '@/db/schema';
import { requireFeature } from '@/lib/feature-flags-server';
import {
  DECLARATIONS_VERSION,
  NOT_A_VOTER_MESSAGE,
  checkPhotoBytes,
  getElectionWindow,
  validateNomination,
  type NominationErrors,
} from '@/lib/elections';
import { writeElectionLog } from '@/lib/elections-server';
import { getEventImagesBucket } from '@/lib/r2';
import { requireRegisteredUser } from '@/lib/registration-server';
import { formatTorontoReadable, formatTorontoTimestamp } from '@/lib/toronto-time';

export const dynamic = 'force-dynamic';

const fieldErrors = (errors: NominationErrors, status = 400) =>
  NextResponse.json({ error: 'Please fix the highlighted fields.', fieldErrors: errors }, { status });

/**
 * Submits the signed-in member's self-nomination (multipart form with the
 * photo). One per member per election; read-only once submitted.
 */
export async function POST(request: NextRequest) {
  const blocked = await requireFeature('elections');
  if (blocked) return blocked;

  const registered = await requireRegisteredUser();
  if (!registered.ok) return registered.response;
  const { userId, current } = registered;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'The form could not be read. Please try again.' }, { status: 400 });
  }

  const db = getDb();
  const electionId = String(form.get('electionId') ?? '');
  const election = await db
    .select()
    .from(elections)
    .where(eq(elections.id, electionId))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (election?.status === 'completed') {
    return NextResponse.json({ error: 'This election is complete. Nominations are closed.' }, { status: 403 });
  }
  if (!election || election.status !== 'active') {
    return NextResponse.json({ error: 'This election is not accepting nominations.' }, { status: 404 });
  }

  // The deadline is enforced here, on the server
  const window = getElectionWindow(election);
  if (window === 'not_open') {
    return NextResponse.json({ error: `Nominations open at ${formatTorontoReadable(election.opensAt)}.` }, { status: 403 });
  }
  if (window === 'closed') {
    return NextResponse.json({ error: `Nominations closed at ${formatTorontoReadable(election.closesAt)}.` }, { status: 403 });
  }

  const account = await db
    .select({ name: users.name, email: users.email, status: users.status, approvedVoter: users.approvedVoter })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (!account || account.status !== 'active' || !account.approvedVoter) {
    return NextResponse.json({ error: NOT_A_VOTER_MESSAGE, notVoter: true }, { status: 403 });
  }

  const existing = await db
    .select({ id: nominations.id })
    .from(nominations)
    .where(and(eq(nominations.electionId, election.id), eq(nominations.userId, userId)))
    .limit(1);
  if (existing.length > 0) {
    return NextResponse.json({ error: 'You have already submitted a nomination.', alreadySubmitted: true }, { status: 409 });
  }

  // With a single position members aren't asked to choose: use it, even if
  // their page was loaded before the positions were changed
  const posts = await db
    .select({ id: electionPosts.id, title: electionPosts.title })
    .from(electionPosts)
    .where(eq(electionPosts.electionId, election.id));
  if (posts.length === 0) {
    return NextResponse.json({ error: 'Nominations are not ready yet. Please try again later.' }, { status: 409 });
  }

  const checked = validateNomination({
    postId: posts.length === 1 ? posts[0].id : form.get('postId'),
    ballotName: form.get('ballotName'),
    phone: form.get('phone'),
    city: form.get('city'),
    about: form.get('about'),
    goals: form.get('goals'),
    declarations: form.getAll('declarations'),
  });
  const errors: NominationErrors = checked.ok ? {} : { ...checked.errors };

  const photo = form.get('photo');
  let photoBytes: Uint8Array | null = null;
  let photoCheck: ReturnType<typeof checkPhotoBytes> | null = null;
  if (!(photo instanceof File) || photo.size === 0) {
    errors.photo = 'Add a photo of yourself with a clear view of your face.';
  } else if (photo.size > 5 * 1024 * 1024) {
    errors.photo = 'The photo must be smaller than 5 MB. Try a smaller copy of it.';
  } else {
    photoBytes = new Uint8Array(await photo.arrayBuffer());
    photoCheck = checkPhotoBytes(photoBytes);
    if (!photoCheck.ok) errors.photo = photoCheck.error;
  }

  if (!checked.ok || errors.photo || !photoBytes || !photoCheck?.ok) return fieldErrors(errors);
  const fields = checked.value;

  const post = posts.find((p) => p.id === fields.postId) ?? null;
  if (!post) return fieldErrors({ postId: 'Choose one of the positions listed.' });

  // Photo first: if saving the nomination then fails (e.g. a second click got
  // there first), the stored photo is removed again.
  const id = crypto.randomUUID();
  const photoKey = `nominations/${election.id}/${id}.${photoCheck.extension}`;
  const bucket = getEventImagesBucket();
  await bucket.put(photoKey, photoBytes, { httpMetadata: { contentType: photoCheck.type } });

  const now = new Date().toISOString();
  const record = {
    id,
    electionId: election.id,
    postId: post.id,
    userId,
    fullName: account.name,
    email: account.email,
    ballotName: fields.ballotName,
    phone: fields.phone,
    city: fields.city,
    about: fields.about,
    goals: fields.goals,
    photoKey,
    photoContentType: photoCheck.type,
    declarationsVersion: DECLARATIONS_VERSION,
    status: 'submitted',
    submittedAt: now,
    submittedAtToronto: formatTorontoTimestamp(now),
    createdAt: now,
    updatedAt: now,
  };
  try {
    await db.insert(nominations).values(record);
  } catch (error) {
    await bucket.delete(photoKey).catch(() => {});
    const message = error instanceof Error ? error.message : String(error);
    if (/UNIQUE/i.test(message)) {
      return NextResponse.json({ error: 'You have already submitted a nomination.', alreadySubmitted: true }, { status: 409 });
    }
    throw error;
  }

  await writeElectionLog(db, request, {
    electionId: election.id,
    nominationId: id,
    action: 'nomination_submitted',
    actorEmail: current.email,
    actorRole: 'candidate',
    details: {
      snapshot: { ...record, declarations: fields.declarations, photoBytes: photoBytes.length },
    },
  });

  const [{ runInBackground }, emails] = await Promise.all([import('@/lib/background'), import('@/lib/emails/nomination')]);
  const emailData = { ...record, electionTitle: election.title, postTitle: post.title };
  runInBackground('nomination copy to candidate', emails.sendNominationCopyToCandidate(emailData, election.thankYouMessage));
  runInBackground('nomination notice to commissioners', emails.sendNominationNoticeToCommissioners(emailData, request.nextUrl.origin));

  return NextResponse.json({ ok: true, id, submittedAtToronto: record.submittedAtToronto, thankYouMessage: election.thankYouMessage }, { status: 201 });
}
