import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { electionPosts, nominations, users } from '@/db/schema';
import { isFeatureEnabled } from '@/lib/feature-flags-server';
import { getElectionWindow } from '@/lib/elections';
import { getCurrentElection, getElectionPosts, isElectionCommissioner, nominationPhotoUrl } from '@/lib/elections-server';
import { getCurrentUser } from '@/lib/registration-server';
import { formatTorontoReadable } from '@/lib/toronto-time';
import { resolveSender } from '@/lib/email-senders-server';

export const dynamic = 'force-dynamic';

/**
 * Everything the Elections page needs: the current election, whether
 * nominations are open, whether this member may nominate, and their own
 * nomination (read-only once submitted).
 */
export async function GET() {
  if (!(await isFeatureEnabled('elections'))) {
    return NextResponse.json({ enabled: false, election: null }, { status: 200 });
  }

  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });

  const db = getDb();
  const election = await getCurrentElection(db);
  const userId = current.user?.id ?? null;
  const isCommissioner = await isElectionCommissioner(db, userId);

  if (!election) {
    return NextResponse.json({ enabled: true, election: null, viewer: { isCommissioner } });
  }

  const [posts, account, mine, commissionersSender] = await Promise.all([
    getElectionPosts(db, election.id),
    userId
      ? db
          .select({ name: users.name, email: users.email, status: users.status, approvedVoter: users.approvedVoter })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : null,
    userId
      ? db
          .select({
            id: nominations.id,
            postTitle: electionPosts.title,
            fullName: nominations.fullName,
            email: nominations.email,
            ballotName: nominations.ballotName,
            phone: nominations.phone,
            city: nominations.city,
            about: nominations.about,
            goals: nominations.goals,
            submittedAtToronto: nominations.submittedAtToronto,
            photoKey: nominations.photoKey,
          })
          .from(nominations)
          .innerJoin(electionPosts, eq(electionPosts.id, nominations.postId))
          .where(and(eq(nominations.electionId, election.id), eq(nominations.userId, userId)))
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : null,
    resolveSender('elections'),
  ]);

  const isVoter = Boolean(account && account.status === 'active' && account.approvedVoter && current.registrationStatus === 'complete');

  return NextResponse.json({
    enabled: true,
    election: {
      id: election.id,
      title: election.title,
      intro: election.intro,
      thankYouMessage: election.thankYouMessage,
      opensAt: election.opensAt,
      closesAt: election.closesAt,
      opensAtText: formatTorontoReadable(election.opensAt),
      closesAtText: formatTorontoReadable(election.closesAt),
      window: election.status === 'completed' ? 'closed' : getElectionWindow(election),
      completed: election.status === 'completed',
      candidatesPublished: Boolean(election.candidatesPublishedAt),
      commissionersEmail: commissionersSender.address,
    },
    posts,
    viewer: {
      fullName: account?.name ?? current.sessionName ?? '',
      email: current.email,
      registrationStatus: current.registrationStatus,
      isVoter,
      isCommissioner,
    },
    nomination: mine ? (({ photoKey, ...rest }) => ({ ...rest, photoUrl: nominationPhotoUrl(rest.id, photoKey) }))(mine) : null,
  });
}
