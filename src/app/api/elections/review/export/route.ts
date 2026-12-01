import { NextRequest, NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { electionPosts, nominations } from '@/db/schema';
import { toCsv } from '@/lib/csv';
import { requireFeature } from '@/lib/feature-flags-server';
import { NOMINATION_STATUSES, isNominationStatus, photoExportName } from '@/lib/elections';
import { requireCommissioner, resolveReviewElection, writeElectionLog } from '@/lib/elections-server';
import { formatTorontoTimestamp } from '@/lib/toronto-time';

export const dynamic = 'force-dynamic';

/** Commissioners: every nomination as CSV (for ElectionBuddy and records). */
export async function GET(request: NextRequest) {
  const blocked = await requireFeature('elections');
  if (blocked) return blocked;
  const commissioner = await requireCommissioner();
  if (!commissioner.ok) return commissioner.response;

  const db = getDb();
  const election = await resolveReviewElection(db, request.nextUrl.searchParams.get('electionId'));
  if (!election) return NextResponse.json({ error: 'Election not found.' }, { status: 404 });

  const rows = await db
    .select({
      id: nominations.id,
      postTitle: electionPosts.title,
      status: nominations.status,
      fullName: nominations.fullName,
      ballotName: nominations.ballotName,
      email: nominations.email,
      phone: nominations.phone,
      city: nominations.city,
      about: nominations.about,
      goals: nominations.goals,
      photoContentType: nominations.photoContentType,
      submittedAtToronto: nominations.submittedAtToronto,
      declarationsVersion: nominations.declarationsVersion,
      commissionerNote: nominations.commissionerNote,
      statusUpdatedBy: nominations.statusUpdatedBy,
      statusUpdatedAt: nominations.statusUpdatedAt,
    })
    .from(nominations)
    .innerJoin(electionPosts, eq(electionPosts.id, nominations.postId))
    .where(eq(nominations.electionId, election.id))
    .orderBy(asc(nominations.submittedAt));

  const header = [
    'Nomination ID', 'Position', 'Status', 'Full name', 'Name on ballot', 'Email', 'Phone', 'City or area',
    'About you', 'What they would like to work on', 'Photo file (in ZIP)', 'Submitted (Toronto)', 'Declarations version',
    'Commissioners note', 'Status changed by', 'Status changed (Toronto)',
  ];
  const csv = toCsv(
    header,
    rows.map((r) => [
      r.id, r.postTitle, isNominationStatus(r.status) ? NOMINATION_STATUSES[r.status] : r.status, r.fullName, r.ballotName,
      r.email, r.phone, r.city, r.about, r.goals, photoExportName(r.ballotName, r.id, r.photoContentType),
      r.submittedAtToronto, r.declarationsVersion, r.commissionerNote, r.statusUpdatedBy,
      r.statusUpdatedAt ? formatTorontoTimestamp(r.statusUpdatedAt) : '',
    ]),
  );

  await writeElectionLog(db, request, {
    electionId: election.id,
    action: 'exported_csv',
    actorEmail: commissioner.email,
    actorRole: 'commissioner',
    details: { rows: rows.length },
  });

  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="abcc-nominations-${date}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
