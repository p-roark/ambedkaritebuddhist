import { NextResponse, type NextRequest } from 'next/server';
import { and, asc, desc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { electionCommissioners, electionLog, electionPosts, elections } from '@/db/schema';
import { getCurrentUser, type CurrentUser } from '@/lib/registration-server';

type Db = ReturnType<typeof getDb>;
export type ElectionRow = typeof elections.$inferSelect;
export type ElectionActorRole = 'candidate' | 'commissioner' | 'admin';

/** Network address and browser of the request, for the election log. */
export function requestMeta(request: NextRequest): { ip: string | null; userAgent: string | null } {
  const ip =
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    null;
  const userAgent = request.headers.get('user-agent');
  return { ip: ip || null, userAgent: userAgent ? userAgent.slice(0, 300) : null };
}

/**
 * Adds an entry to the append-only election log. The database refuses
 * updates and deletes on this table, so entries are permanent.
 */
export async function writeElectionLog(
  db: Db,
  request: NextRequest,
  entry: {
    electionId: string | null;
    nominationId?: string | null;
    action: string;
    actorEmail: string;
    actorRole: ElectionActorRole;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  const { ip, userAgent } = requestMeta(request);
  await db.insert(electionLog).values({
    id: crypto.randomUUID(),
    electionId: entry.electionId,
    nominationId: entry.nominationId ?? null,
    action: entry.action,
    actorEmail: entry.actorEmail,
    actorRole: entry.actorRole,
    details: JSON.stringify(entry.details ?? {}),
    ip,
    userAgent,
    createdAt: new Date().toISOString(),
  });
}

/**
 * The election members see: the most recent active one, otherwise the most
 * recently completed one (so its published candidates stay visible until an
 * admin archives it or starts a new election).
 */
export async function getCurrentElection(db: Db): Promise<ElectionRow | null> {
  const active = await db
    .select()
    .from(elections)
    .where(eq(elections.status, 'active'))
    .orderBy(desc(elections.opensAt))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (active) return active;
  return db
    .select()
    .from(elections)
    .where(eq(elections.status, 'completed'))
    .orderBy(desc(elections.completedAt))
    .limit(1)
    .then((rows) => rows[0] ?? null);
}

export async function getElectionPosts(db: Db, electionId: string) {
  return db
    .select({ id: electionPosts.id, title: electionPosts.title, description: electionPosts.description, seats: electionPosts.seats })
    .from(electionPosts)
    .where(eq(electionPosts.electionId, electionId))
    .orderBy(asc(electionPosts.displayOrder), asc(electionPosts.createdAt));
}

export async function isElectionCommissioner(db: Db, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const row = await db
    .select({ userId: electionCommissioners.userId })
    .from(electionCommissioners)
    .where(and(eq(electionCommissioners.userId, userId)))
    .limit(1);
  return row.length > 0;
}

/**
 * For Commissioners-only routes. Being an admin is not enough: Commissioners
 * are named members (Dashboard → Elections), because they see phone numbers
 * and private notes.
 */
export async function requireCommissioner(): Promise<
  { ok: true; current: CurrentUser; userId: string; email: string } | { ok: false; response: NextResponse }
> {
  const current = await getCurrentUser();
  if (!current) return { ok: false, response: NextResponse.json({ error: 'Please sign in.' }, { status: 401 }) };
  const userId = current.user?.id;
  if (!userId || !(await isElectionCommissioner(getDb(), userId))) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Only the Election Commissioners can see this page.' }, { status: 403 }),
    };
  }
  return { ok: true, current, userId, email: current.email };
}

/** URL of a nomination's photo (access is checked by the photo route). */
export function nominationPhotoUrl(nominationId: string, version?: string): string {
  const url = `/api/elections/nominations/${encodeURIComponent(nominationId)}/photo`;
  // The version (e.g. the stored photo key) changes when a Commissioner replaces the photo, so browsers don't show a cached old one
  return version ? `${url}?v=${encodeURIComponent(version.slice(-24))}` : url;
}

/** The election a Commissioners' request is about: ?electionId=…, else the current one. */
export async function resolveReviewElection(db: Db, electionId: string | null): Promise<ElectionRow | null> {
  if (electionId) {
    return db
      .select()
      .from(elections)
      .where(eq(elections.id, electionId))
      .limit(1)
      .then((rows) => rows[0] ?? null);
  }
  return (
    (await getCurrentElection(db)) ??
    db
      .select()
      .from(elections)
      .orderBy(desc(elections.createdAt))
      .limit(1)
      .then((rows) => rows[0] ?? null)
  );
}
