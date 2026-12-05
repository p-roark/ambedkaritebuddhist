import { NextResponse } from 'next/server';
import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { electionPosts, nominations } from '@/db/schema';
import { requireFeature } from '@/lib/feature-flags-server';
import { getCurrentElection, nominationPhotoUrl } from '@/lib/elections-server';
import { requireRegisteredUser } from '@/lib/registration-server';

export const dynamic = 'force-dynamic';

/**
 * Published candidates for signed-in members: Eligible nominations only, and
 * only profile fields (never phone numbers, emails or Commissioners' notes).
 */
export async function GET() {
  const blocked = await requireFeature('elections');
  if (blocked) return blocked;
  const registered = await requireRegisteredUser();
  if (!registered.ok) return registered.response;

  const db = getDb();
  const election = await getCurrentElection(db);
  if (!election || !election.candidatesPublishedAt) {
    return NextResponse.json({ published: false, election: election ? { title: election.title } : null, candidates: [] });
  }

  const rows = await db
    .select({
      id: nominations.id,
      postTitle: electionPosts.title,
      ballotName: nominations.ballotName,
      city: nominations.city,
      about: nominations.about,
      goals: nominations.goals,
      photoKey: nominations.photoKey,
    })
    .from(nominations)
    .innerJoin(electionPosts, eq(electionPosts.id, nominations.postId))
    .where(and(eq(nominations.electionId, election.id), eq(nominations.status, 'eligible')))
    .orderBy(asc(electionPosts.displayOrder), asc(nominations.ballotName));

  return NextResponse.json({
    published: true,
    election: { title: election.title },
    candidates: rows.map(({ photoKey, ...r }) => ({ ...r, photoUrl: nominationPhotoUrl(r.id, photoKey) })),
  });
}
