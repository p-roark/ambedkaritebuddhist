import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { nominations } from '@/db/schema';
import { requireFeature } from '@/lib/feature-flags-server';
import { NOMINATION_STATUSES, isNominationStatus } from '@/lib/elections';
import { requireCommissioner, writeElectionLog } from '@/lib/elections-server';

export const dynamic = 'force-dynamic';

const MAX_NOTE = 2000;

/** Commissioners: change a nomination's status and/or private note. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = await requireFeature('elections');
  if (blocked) return blocked;
  const commissioner = await requireCommissioner();
  if (!commissioner.ok) return commissioner.response;

  const body = (await request.json().catch(() => ({}))) as { status?: unknown; note?: unknown };
  const { id } = await params;
  const db = getDb();
  const existing = await db
    .select({ electionId: nominations.electionId, status: nominations.status, note: nominations.commissionerNote })
    .from(nominations)
    .where(eq(nominations.id, id))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (!existing) return NextResponse.json({ error: 'Nomination not found.' }, { status: 404 });

  const status = body.status === undefined ? existing.status : body.status;
  if (!isNominationStatus(status)) {
    return NextResponse.json({ error: `Status must be one of: ${Object.values(NOMINATION_STATUSES).join(', ')}.` }, { status: 400 });
  }
  const note = body.note === undefined ? existing.note : String(body.note ?? '').trim() || null;
  if (note && note.length > MAX_NOTE) {
    return NextResponse.json({ error: `Keep the note under ${MAX_NOTE} characters.` }, { status: 400 });
  }
  if (status === existing.status && note === existing.note) return NextResponse.json({ ok: true, changed: false });

  const now = new Date().toISOString();
  await db
    .update(nominations)
    .set({ status, commissionerNote: note, statusUpdatedBy: commissioner.email, statusUpdatedAt: now, updatedAt: now })
    .where(eq(nominations.id, id));

  await writeElectionLog(db, request, {
    electionId: existing.electionId,
    nominationId: id,
    action: status !== existing.status ? 'status_changed' : 'note_changed',
    actorEmail: commissioner.email,
    actorRole: 'commissioner',
    details: {
      ...(status !== existing.status ? { from: existing.status, to: status } : {}),
      ...(note !== existing.note ? { noteBefore: existing.note, noteAfter: note } : {}),
    },
  });

  return NextResponse.json({ ok: true, changed: true });
}
