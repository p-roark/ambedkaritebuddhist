import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { elections, nominations } from '@/db/schema';
import { isFeatureEnabled } from '@/lib/feature-flags-server';
import { isElectionCommissioner } from '@/lib/elections-server';
import { getEventImagesBucket } from '@/lib/r2';
import { getCurrentUser } from '@/lib/registration-server';

export const dynamic = 'force-dynamic';

/**
 * A nomination photo. Private: only the candidate and the Commissioners can see
 * it, until the Commissioners publish candidates — then registered members can
 * see the photos of Eligible candidates.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const notFound = () => new Response('Not found', { status: 404 });
  if (!(await isFeatureEnabled('elections'))) return notFound();

  const current = await getCurrentUser();
  if (!current?.user) return new Response('Please sign in', { status: 401 });

  const { id } = await params;
  const db = getDb();
  const row = await db
    .select({
      userId: nominations.userId,
      status: nominations.status,
      photoKey: nominations.photoKey,
      photoContentType: nominations.photoContentType,
      publishedAt: elections.candidatesPublishedAt,
    })
    .from(nominations)
    .innerJoin(elections, eq(elections.id, nominations.electionId))
    .where(eq(nominations.id, id))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (!row) return notFound();

  const isOwner = row.userId === current.user.id;
  const isPublic = Boolean(row.publishedAt) && row.status === 'eligible' && current.registrationStatus === 'complete';
  if (!isOwner && !isPublic && !(await isElectionCommissioner(db, current.user.id))) return notFound();

  const object = await getEventImagesBucket().get(row.photoKey);
  if (!object) return notFound();

  return new Response(object.body, {
    headers: {
      'content-type': row.photoContentType,
      // Never cached by shared caches: access depends on who is signed in
      'cache-control': 'private, max-age=300',
      'x-content-type-options': 'nosniff',
    },
  });
}
