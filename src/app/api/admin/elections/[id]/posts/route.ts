import { NextRequest, NextResponse } from 'next/server';
import { count, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { electionPosts, elections } from '@/db/schema';
import { requireAdmin } from '@/lib/admin-auth';
import { validatePost } from '@/lib/elections-admin';
import { writeElectionLog } from '@/lib/elections-server';

export const dynamic = 'force-dynamic';

/** Admins: add a position to an election. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { id } = await params;
  const checked = validatePost((await request.json().catch(() => ({}))) as Record<string, unknown>);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });

  const db = getDb();
  const exists = await db.select({ id: elections.id }).from(elections).where(eq(elections.id, id)).limit(1);
  if (exists.length === 0) return NextResponse.json({ error: 'Election not found.' }, { status: 404 });
  const [{ n }] = await db.select({ n: count() }).from(electionPosts).where(eq(electionPosts.electionId, id));

  const now = new Date().toISOString();
  const postId = crypto.randomUUID();
  await db.insert(electionPosts).values({ id: postId, electionId: id, ...checked.value, displayOrder: n, createdAt: now, updatedAt: now });
  await writeElectionLog(db, request, { electionId: id, action: 'post_added', actorEmail: admin.email, actorRole: 'admin', details: { postId, ...checked.value } });
  return NextResponse.json({ ok: true, id: postId }, { status: 201 });
}
