import { NextRequest, NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { electionPosts, elections, nominations } from '@/db/schema';
import { requireFeature } from '@/lib/feature-flags-server';
import { getElectionWindow } from '@/lib/elections';
import { nominationPhotoUrl, requireCommissioner, resolveReviewElection } from '@/lib/elections-server';
import { formatTorontoReadable, formatTorontoTimestamp } from '@/lib/toronto-time';

export const dynamic = 'force-dynamic';

/** Commissioners: every nomination in an election, with private details. */
export async function GET(request: NextRequest) {
  const blocked = await requireFeature('elections');
  if (blocked) return blocked;
  const commissioner = await requireCommissioner();
  if (!commissioner.ok) return commissioner.response;

  const db = getDb();
  const election = await resolveReviewElection(db, request.nextUrl.searchParams.get('electionId'));
  const allElections = await db
    .select({ id: elections.id, title: elections.title, status: elections.status })
    .from(elections)
    .orderBy(desc(elections.createdAt));
  if (!election) return NextResponse.json({ elections: allElections, election: null, nominations: [] });

  const rows = await db
    .select({
      id: nominations.id,
      postId: nominations.postId,
      postTitle: electionPosts.title,
      fullName: nominations.fullName,
      email: nominations.email,
      ballotName: nominations.ballotName,
      phone: nominations.phone,
      city: nominations.city,
      about: nominations.about,
      goals: nominations.goals,
      status: nominations.status,
      commissionerNote: nominations.commissionerNote,
      statusUpdatedBy: nominations.statusUpdatedBy,
      statusUpdatedAt: nominations.statusUpdatedAt,
      submittedAt: nominations.submittedAt,
      submittedAtToronto: nominations.submittedAtToronto,
      declarationsVersion: nominations.declarationsVersion,
      photoKey: nominations.photoKey,
    })
    .from(nominations)
    .innerJoin(electionPosts, eq(electionPosts.id, nominations.postId))
    .where(eq(nominations.electionId, election.id))
    .orderBy(asc(nominations.submittedAt));

  return NextResponse.json({
    elections: allElections,
    election: {
      id: election.id,
      title: election.title,
      opensAtText: formatTorontoReadable(election.opensAt),
      closesAtText: formatTorontoReadable(election.closesAt),
      status: election.status,
      window: election.status === 'completed' ? 'closed' : getElectionWindow(election),
      completedAtToronto: election.completedAt ? formatTorontoTimestamp(election.completedAt) : null,
      completedBy: election.completedBy,
      completionNote: election.completionNote,
      candidatesPublishedAt: election.candidatesPublishedAt,
      candidatesPublishedAtToronto: election.candidatesPublishedAt ? formatTorontoTimestamp(election.candidatesPublishedAt) : null,
      candidatesPublishedBy: election.candidatesPublishedBy,
    },
    posts: await db
      .select({ id: electionPosts.id, title: electionPosts.title })
      .from(electionPosts)
      .where(eq(electionPosts.electionId, election.id))
      .orderBy(asc(electionPosts.displayOrder)),
    nominations: rows.map(({ photoKey, ...r }) => ({
      ...r,
      photoUrl: nominationPhotoUrl(r.id, photoKey),
      statusUpdatedAtToronto: r.statusUpdatedAt ? formatTorontoTimestamp(r.statusUpdatedAt) : null,
    })),
  });
}
