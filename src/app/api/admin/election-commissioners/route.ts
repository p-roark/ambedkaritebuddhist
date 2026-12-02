import { NextRequest, NextResponse } from 'next/server';
import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { electionCommissioners, users } from '@/db/schema';
import { requireAdmin } from '@/lib/admin-auth';
import { writeElectionLog } from '@/lib/elections-server';
import { isListedMember } from '@/lib/member-scope';

export const dynamic = 'force-dynamic';

/** Admins: the members who are Election Commissioners. */
export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const rows = await getDb()
    .select({ userId: electionCommissioners.userId, name: users.name, email: users.email, addedBy: electionCommissioners.addedBy, addedAt: electionCommissioners.addedAt })
    .from(electionCommissioners)
    .innerJoin(users, eq(users.id, electionCommissioners.userId))
    .orderBy(asc(users.name));
  return NextResponse.json({ commissioners: rows });
}

/** Admins: make a member a Commissioner ({ userId }). */
export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { userId } = (await request.json().catch(() => ({}))) as { userId?: string };
  const db = getDb();
  const member = await db
    .select({ id: users.id, name: users.name, email: users.email, status: users.status })
    .from(users)
    .where(and(eq(users.id, String(userId ?? '')), isListedMember()))
    .limit(1)
    .then((r) => r[0] ?? null);
  if (!member || member.status !== 'active') return NextResponse.json({ error: 'Choose an active member.' }, { status: 400 });

  await db
    .insert(electionCommissioners)
    .values({ userId: member.id, addedBy: admin.email, addedAt: new Date().toISOString() })
    .onConflictDoNothing();
  await writeElectionLog(db, request, {
    electionId: null,
    action: 'commissioner_added',
    actorEmail: admin.email,
    actorRole: 'admin',
    details: { userId: member.id, name: member.name, email: member.email },
  });
  return NextResponse.json({ ok: true }, { status: 201 });
}

/** Admins: remove a Commissioner (?userId=…). */
export async function DELETE(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const userId = request.nextUrl.searchParams.get('userId') ?? '';
  const db = getDb();
  const removed = await db.delete(electionCommissioners).where(eq(electionCommissioners.userId, userId)).returning({ userId: electionCommissioners.userId });
  if (removed.length === 0) return NextResponse.json({ error: 'Not a Commissioner.' }, { status: 404 });
  await writeElectionLog(db, request, { electionId: null, action: 'commissioner_removed', actorEmail: admin.email, actorRole: 'admin', details: { userId } });
  return NextResponse.json({ ok: true });
}
