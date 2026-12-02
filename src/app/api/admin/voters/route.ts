import { NextRequest, NextResponse } from 'next/server';
import { and, asc, eq, inArray, isNotNull, or } from 'drizzle-orm';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { requireAdmin } from '@/lib/admin-auth';
import { writeElectionLog } from '@/lib/elections-server';
import { isListedMember } from '@/lib/member-scope';

export const dynamic = 'force-dynamic';

/** Admins: active members and whether each is on the approved voters' list. */
export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const rows = await getDb()
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      registrationCompletedAt: users.registrationCompletedAt,
      role: users.role,
      approvedVoter: users.approvedVoter,
      approvedVoterAt: users.approvedVoterAt,
      approvedVoterBy: users.approvedVoterBy,
    })
    .from(users)
    .where(and(eq(users.status, 'active'), isListedMember()))
    .orderBy(asc(users.name));
  return NextResponse.json({ members: rows });
}

const MAX_IDS = 500;

/**
 * Admins: change the voters' list.
 * { userIds: string[], approved: boolean } — approve or remove those members
 * { approveAllRegistered: true } — approve every active member who has completed registration, and admins
 */
export async function PATCH(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as { userIds?: unknown; approved?: unknown; approveAllRegistered?: unknown };
  const db = getDb();
  const now = new Date().toISOString();

  let where;
  let approved: boolean;
  if (body.approveAllRegistered === true) {
    approved = true;
    // Registered = completed the form, or an admin (let in without it)
    where = and(
      eq(users.status, 'active'),
      isListedMember(),
      or(isNotNull(users.registrationCompletedAt), eq(users.role, 'ADMIN')),
      eq(users.approvedVoter, false),
    );
  } else {
    const ids = Array.isArray(body.userIds) ? [...new Set(body.userIds.map(String))] : [];
    if (ids.length === 0 || ids.length > MAX_IDS || typeof body.approved !== 'boolean') {
      return NextResponse.json({ error: 'Choose members and whether to approve or remove them.' }, { status: 400 });
    }
    approved = body.approved;
    where = and(inArray(users.id, ids), isListedMember(), eq(users.approvedVoter, !approved));
  }

  const changed = await db
    .update(users)
    .set(approved ? { approvedVoter: true, approvedVoterAt: now, approvedVoterBy: admin.email } : { approvedVoter: false, approvedVoterAt: now, approvedVoterBy: admin.email })
    .where(where)
    .returning({ id: users.id, email: users.email });

  if (changed.length > 0) {
    await writeElectionLog(db, request, {
      electionId: null,
      action: approved ? 'voters_approved' : 'voters_removed',
      actorEmail: admin.email,
      actorRole: 'admin',
      details: { count: changed.length, emails: changed.map((c) => c.email), bulk: body.approveAllRegistered === true },
    });
  }
  return NextResponse.json({ ok: true, changed: changed.length });
}
