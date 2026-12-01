import { NextRequest, NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { electionLog } from '@/db/schema';
import { requireFeature } from '@/lib/feature-flags-server';
import { requireCommissioner } from '@/lib/elections-server';
import { formatTorontoTimestamp } from '@/lib/toronto-time';

export const dynamic = 'force-dynamic';

/** Commissioners: the history of one nomination, oldest first. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = await requireFeature('elections');
  if (blocked) return blocked;
  const commissioner = await requireCommissioner();
  if (!commissioner.ok) return commissioner.response;

  const { id } = await params;
  const rows = await getDb()
    .select()
    .from(electionLog)
    .where(eq(electionLog.nominationId, id))
    .orderBy(asc(electionLog.createdAt));

  return NextResponse.json({
    entries: rows.map((r) => {
      let details: Record<string, unknown> = {};
      try {
        details = JSON.parse(r.details) as Record<string, unknown>;
      } catch {
        /* keep empty */
      }
      // The submission snapshot repeats the nomination; keep the list readable
      const { snapshot, ...rest } = details;
      return {
        id: r.id,
        action: r.action,
        actorEmail: r.actorEmail,
        actorRole: r.actorRole,
        details: rest,
        hasSnapshot: Boolean(snapshot),
        ip: r.ip,
        userAgent: r.userAgent,
        atToronto: formatTorontoTimestamp(r.createdAt),
      };
    }),
  });
}
