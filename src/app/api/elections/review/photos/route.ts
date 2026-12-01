import { NextRequest, NextResponse } from 'next/server';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { getDb } from '@/db';
import { nominations } from '@/db/schema';
import { requireFeature } from '@/lib/feature-flags-server';
import { isNominationStatus, photoExportName, type NominationStatus } from '@/lib/elections';
import { requireCommissioner, resolveReviewElection, writeElectionLog } from '@/lib/elections-server';
import { getEventImagesBucket } from '@/lib/r2';
import { createZip, type ZipEntry } from '@/lib/zip';

export const dynamic = 'force-dynamic';

/**
 * Commissioners: all nomination photos in one ZIP, named to match the CSV.
 * ?status=eligible (or a comma list) limits it to those statuses.
 */
export async function GET(request: NextRequest) {
  const blocked = await requireFeature('elections');
  if (blocked) return blocked;
  const commissioner = await requireCommissioner();
  if (!commissioner.ok) return commissioner.response;

  const db = getDb();
  const election = await resolveReviewElection(db, request.nextUrl.searchParams.get('electionId'));
  if (!election) return NextResponse.json({ error: 'Election not found.' }, { status: 404 });

  const statuses = (request.nextUrl.searchParams.get('status') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(isNominationStatus) as NominationStatus[];

  const rows = await db
    .select({
      id: nominations.id,
      ballotName: nominations.ballotName,
      photoKey: nominations.photoKey,
      photoContentType: nominations.photoContentType,
      submittedAt: nominations.submittedAt,
    })
    .from(nominations)
    .where(
      statuses.length > 0
        ? and(eq(nominations.electionId, election.id), inArray(nominations.status, statuses))
        : eq(nominations.electionId, election.id),
    )
    .orderBy(asc(nominations.submittedAt));

  const bucket = getEventImagesBucket();
  const entries: ZipEntry[] = [];
  const missing: string[] = [];
  for (const r of rows) {
    const object = await bucket.get(r.photoKey);
    if (!object) {
      missing.push(r.id);
      continue;
    }
    entries.push({
      name: photoExportName(r.ballotName, r.id, r.photoContentType),
      data: new Uint8Array(await object.arrayBuffer()),
      modified: new Date(r.submittedAt),
    });
  }

  await writeElectionLog(db, request, {
    electionId: election.id,
    action: 'exported_photos',
    actorEmail: commissioner.email,
    actorRole: 'commissioner',
    details: { photos: entries.length, statuses, missing },
  });

  const date = new Date().toISOString().slice(0, 10);
  const zip = createZip(entries);
  return new NextResponse(zip.buffer as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="abcc-nomination-photos-${date}.zip"`,
      'Cache-Control': 'no-store',
    },
  });
}
