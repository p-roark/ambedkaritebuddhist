import { NextRequest, NextResponse } from 'next/server';
import { and, count, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { elections, nominations } from '@/db/schema';
import { requireFeature } from '@/lib/feature-flags-server';
import { requireCommissioner, writeElectionLog } from '@/lib/elections-server';

export const dynamic = 'force-dynamic';

/**
 * Commissioners: publish (or unpublish) candidates. When published, signed-in
 * members see the profiles of Eligible candidates on /elections/candidates.
 */
export async function POST(request: NextRequest) {
  const blocked = await requireFeature('elections');
  if (blocked) return blocked;
  const commissioner = await requireCommissioner();
  if (!commissioner.ok) return commissioner.response;

  const body = (await request.json().catch(() => ({}))) as { electionId?: unknown; publish?: unknown };
  const electionId = String(body.electionId ?? '');
  const publish = body.publish === true;
  const db = getDb();
  const election = await db
    .select({ id: elections.id, publishedAt: elections.candidatesPublishedAt })
    .from(elections)
    .where(eq(elections.id, electionId))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (!election) return NextResponse.json({ error: 'Election not found.' }, { status: 404 });

  const [{ n: eligible }] = await db
    .select({ n: count() })
    .from(nominations)
    .where(and(eq(nominations.electionId, electionId), eq(nominations.status, 'eligible')));
  if (publish && eligible === 0) {
    return NextResponse.json({ error: 'Mark at least one nomination Eligible before publishing.' }, { status: 400 });
  }

  const now = new Date().toISOString();
  await db
    .update(elections)
    .set(
      publish
        ? { candidatesPublishedAt: now, candidatesPublishedBy: commissioner.email, updatedAt: now }
        : { candidatesPublishedAt: null, candidatesPublishedBy: null, updatedAt: now },
    )
    .where(eq(elections.id, electionId));

  await writeElectionLog(db, request, {
    electionId,
    action: publish ? 'candidates_published' : 'candidates_unpublished',
    actorEmail: commissioner.email,
    actorRole: 'commissioner',
    details: { eligibleCandidates: eligible },
  });

  return NextResponse.json({ ok: true, published: publish, eligibleCandidates: eligible });
}
