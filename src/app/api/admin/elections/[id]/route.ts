import { NextRequest, NextResponse } from 'next/server';
import { and, count, eq, ne } from 'drizzle-orm';
import { getDb } from '@/db';
import { elections, nominations } from '@/db/schema';
import { requireAdmin } from '@/lib/admin-auth';
import { validateElectionSettings } from '@/lib/elections-admin';
import { writeElectionLog } from '@/lib/elections-server';

export const dynamic = 'force-dynamic';
type Params = { params: Promise<{ id: string }> };

/** Admins: change an election's wording, open/close times or status. */
export async function PUT(request: NextRequest, { params }: Params) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const checked = validateElectionSettings(body);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });

  const db = getDb();
  const before = await db.select().from(elections).where(eq(elections.id, id)).limit(1).then((r) => r[0] ?? null);
  if (!before) return NextResponse.json({ error: 'Election not found.' }, { status: 404 });

  const now = new Date().toISOString();
  if (checked.value.status === 'active') {
    await db.update(elections).set({ status: 'archived', updatedAt: now }).where(and(eq(elections.status, 'active'), ne(elections.id, id)));
  }
  await db.update(elections).set({ ...checked.value, updatedAt: now }).where(eq(elections.id, id));

  const changes = Object.fromEntries(
    (Object.keys(checked.value) as Array<keyof typeof checked.value>)
      .filter((k) => before[k] !== checked.value[k])
      .map((k) => [k, { from: before[k], to: checked.value[k] }]),
  );
  if (Object.keys(changes).length > 0) {
    await writeElectionLog(db, request, { electionId: id, action: 'election_updated', actorEmail: admin.email, actorRole: 'admin', details: changes });
  }
  return NextResponse.json({ ok: true });
}

/** Admins: delete an election that has no nominations (e.g. a test). */
export async function DELETE(request: NextRequest, { params }: Params) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { id } = await params;
  const db = getDb();
  const [{ n }] = await db.select({ n: count() }).from(nominations).where(eq(nominations.electionId, id));
  if (n > 0) return NextResponse.json({ error: 'This election has nominations, so it can’t be deleted. Archive it instead.' }, { status: 409 });
  const deleted = await db.delete(elections).where(eq(elections.id, id)).returning({ title: elections.title });
  if (deleted.length === 0) return NextResponse.json({ error: 'Election not found.' }, { status: 404 });
  await writeElectionLog(db, request, { electionId: id, action: 'election_deleted', actorEmail: admin.email, actorRole: 'admin', details: { title: deleted[0].title } });
  return NextResponse.json({ ok: true });
}
