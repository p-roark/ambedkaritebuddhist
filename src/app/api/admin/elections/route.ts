import { NextRequest, NextResponse } from 'next/server';
import { and, asc, count, desc, eq, ne } from 'drizzle-orm';
import { getDb } from '@/db';
import { electionPosts, elections, nominations } from '@/db/schema';
import { requireAdmin } from '@/lib/admin-auth';
import { validateElectionSettings } from '@/lib/elections-admin';
import { writeElectionLog } from '@/lib/elections-server';
import { getElectionWindow } from '@/lib/elections';
import { formatTorontoTimestamp, utcIsoToTorontoLocal } from '@/lib/toronto-time';

export const dynamic = 'force-dynamic';

/**
 * Admins: elections with their positions and nomination counts. No candidate
 * details here — those are for the Election Commissioners only.
 */
export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const db = getDb();
  const [rows, posts, counts] = await Promise.all([
    db.select().from(elections).orderBy(desc(elections.createdAt)),
    db.select().from(electionPosts).orderBy(asc(electionPosts.displayOrder), asc(electionPosts.createdAt)),
    db
      .select({ electionId: nominations.electionId, status: nominations.status, n: count() })
      .from(nominations)
      .groupBy(nominations.electionId, nominations.status),
  ]);

  return NextResponse.json({
    elections: rows.map((e) => ({
      id: e.id,
      title: e.title,
      intro: e.intro,
      thankYouMessage: e.thankYouMessage,
      status: e.status,
      opensAtLocal: utcIsoToTorontoLocal(e.opensAt),
      closesAtLocal: utcIsoToTorontoLocal(e.closesAt),
      window: e.status === 'completed' ? 'closed' : getElectionWindow(e),
      candidatesPublishedAt: e.candidatesPublishedAt,
      completedAtToronto: e.completedAt ? formatTorontoTimestamp(e.completedAt) : null,
      completedBy: e.completedBy,
      completionNote: e.completionNote,
      posts: posts.filter((p) => p.electionId === e.id).map((p) => ({ id: p.id, title: p.title, description: p.description, seats: p.seats })),
      nominationCounts: Object.fromEntries(counts.filter((c) => c.electionId === e.id).map((c) => [c.status, c.n])),
    })),
  });
}

/** Admins: create an election (optionally with its first position). */
export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const checked = validateElectionSettings(body);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
  if (checked.value.status === 'completed') {
    return NextResponse.json({ error: 'A new election starts as Draft or Active.' }, { status: 400 });
  }

  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  if (checked.value.status === 'active') {
    await db.update(elections).set({ status: 'archived', updatedAt: now }).where(and(eq(elections.status, 'active'), ne(elections.id, id)));
  }
  await db.insert(elections).values({ id, ...checked.value, createdBy: admin.email, createdAt: now, updatedAt: now });

  const post = body.post as Record<string, unknown> | undefined;
  if (post && typeof post.title === 'string' && post.title.trim()) {
    const { validatePost } = await import('@/lib/elections-admin');
    const p = validatePost(post);
    if (p.ok) {
      await db.insert(electionPosts).values({ id: crypto.randomUUID(), electionId: id, ...p.value, displayOrder: 0, createdAt: now, updatedAt: now });
    }
  }

  await writeElectionLog(db, request, {
    electionId: id,
    action: 'election_created',
    actorEmail: admin.email,
    actorRole: 'admin',
    details: { ...checked.value },
  });
  return NextResponse.json({ ok: true, id }, { status: 201 });
}
