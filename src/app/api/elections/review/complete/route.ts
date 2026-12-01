import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { elections } from '@/db/schema';
import { requireFeature } from '@/lib/feature-flags-server';
import { requireCommissioner, writeElectionLog } from '@/lib/elections-server';

export const dynamic = 'force-dynamic';

const MAX_NOTE = 2000;

/**
 * Commissioners: complete an election, with an internal note (shown to admins
 * and Commissioners only). No further nominations are accepted; records,
 * exports and the published Candidates page stay available.
 */
export async function POST(request: NextRequest) {
  const blocked = await requireFeature('elections');
  if (blocked) return blocked;
  const commissioner = await requireCommissioner();
  if (!commissioner.ok) return commissioner.response;

  const body = (await request.json().catch(() => ({}))) as { electionId?: unknown; note?: unknown };
  const electionId = String(body.electionId ?? '');
  const note = typeof body.note === 'string' ? body.note.replace(/\r\n/g, '\n').trim() : '';
  if (!note) return NextResponse.json({ error: 'Add a note before completing the election.' }, { status: 400 });
  if (note.length > MAX_NOTE) return NextResponse.json({ error: `Keep the note under ${MAX_NOTE} characters.` }, { status: 400 });

  const db = getDb();
  const election = await db
    .select({ id: elections.id, status: elections.status })
    .from(elections)
    .where(eq(elections.id, electionId))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (!election) return NextResponse.json({ error: 'Election not found.' }, { status: 404 });
  if (election.status === 'completed') return NextResponse.json({ error: 'This election is already complete.' }, { status: 409 });
  if (election.status !== 'active') {
    return NextResponse.json({ error: 'Only an active election can be completed.' }, { status: 409 });
  }

  const now = new Date().toISOString();
  await db
    .update(elections)
    .set({ status: 'completed', completedAt: now, completedBy: commissioner.email, completionNote: note, updatedAt: now })
    .where(eq(elections.id, electionId));

  await writeElectionLog(db, request, {
    electionId,
    action: 'election_completed',
    actorEmail: commissioner.email,
    actorRole: 'commissioner',
    details: { note },
  });

  return NextResponse.json({ ok: true, completedAt: now });
}
