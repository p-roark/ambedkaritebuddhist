import { NextRequest, NextResponse } from 'next/server';
import { and, count, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { electionPosts, nominations } from '@/db/schema';
import { requireAdmin } from '@/lib/admin-auth';
import { validatePost } from '@/lib/elections-admin';
import { writeElectionLog } from '@/lib/elections-server';

export const dynamic = 'force-dynamic';
type Params = { params: Promise<{ id: string; postId: string }> };

/** Admins: edit a position. */
export async function PUT(request: NextRequest, { params }: Params) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { id, postId } = await params;
  const checked = validatePost((await request.json().catch(() => ({}))) as Record<string, unknown>);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });

  const db = getDb();
  const updated = await db
    .update(electionPosts)
    .set({ ...checked.value, updatedAt: new Date().toISOString() })
    .where(and(eq(electionPosts.id, postId), eq(electionPosts.electionId, id)))
    .returning({ id: electionPosts.id });
  if (updated.length === 0) return NextResponse.json({ error: 'Position not found.' }, { status: 404 });
  await writeElectionLog(db, request, { electionId: id, action: 'post_updated', actorEmail: admin.email, actorRole: 'admin', details: { postId, ...checked.value } });
  return NextResponse.json({ ok: true });
}

/** Admins: remove a position nobody has been nominated for. */
export async function DELETE(request: NextRequest, { params }: Params) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { id, postId } = await params;
  const db = getDb();
  const [{ n }] = await db.select({ n: count() }).from(nominations).where(eq(nominations.postId, postId));
  if (n > 0) return NextResponse.json({ error: 'Members have nominated themselves for this position, so it can’t be removed.' }, { status: 409 });
  const [{ remaining }] = await db.select({ remaining: count() }).from(electionPosts).where(eq(electionPosts.electionId, id));
  if (remaining <= 1) {
    return NextResponse.json(
      { error: 'An election needs at least one position, or members can’t nominate. Add the new position first, then remove this one.' },
      { status: 409 },
    );
  }
  const deleted = await db
    .delete(electionPosts)
    .where(and(eq(electionPosts.id, postId), eq(electionPosts.electionId, id)))
    .returning({ title: electionPosts.title });
  if (deleted.length === 0) return NextResponse.json({ error: 'Position not found.' }, { status: 404 });
  await writeElectionLog(db, request, { electionId: id, action: 'post_removed', actorEmail: admin.email, actorRole: 'admin', details: { postId, title: deleted[0].title } });
  return NextResponse.json({ ok: true });
}
