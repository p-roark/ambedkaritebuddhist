'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { NominationForm } from '@/components/elections/nomination-form';
import { Card, ElectionPageShell, ProfileText, Spinner } from '@/components/elections/page-shell';
import type { ElectionsResponse, MyNomination } from '@/components/elections/types';
import { NOT_A_VOTER_MESSAGE } from '@/lib/elections';

const DEFAULT_TITLE = 'ABCC Board Election';
const SUBTITLE = 'Nomination Form';

export default function ElectionsPage() {
  const { status } = useSession();
  const router = useRouter();
  const [data, setData] = useState<ElectionsResponse | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [thankYou, setThankYou] = useState<string | null>(null);

  // Resolves to the page data, or null after redirecting a signed-out visitor
  const fetchData = useCallback(async (): Promise<ElectionsResponse | null> => {
    const res = await fetch('/api/elections', { cache: 'no-store' });
    if (res.status === 401) {
      router.replace(`/auth/login?callbackUrl=${encodeURIComponent('/elections')}`);
      return null;
    }
    if (!res.ok) throw new Error(`Failed to load (${res.status})`);
    return (await res.json()) as ElectionsResponse;
  }, [router]);

  const load = useCallback(
    () =>
      fetchData().then(
        (d) => d && setData(d),
        () => setLoadError(true),
      ),
    [fetchData],
  );

  useEffect(() => {
    if (status === 'loading') return;
    if (status === 'unauthenticated') {
      router.replace(`/auth/login?callbackUrl=${encodeURIComponent('/elections')}`);
      return;
    }
    fetchData().then(
      (d) => d && setData(d),
      () => setLoadError(true),
    );
  }, [status, fetchData, router]);

  const election = data?.election ?? null;
  const title = election?.title || DEFAULT_TITLE;

  return (
    <ElectionPageShell title={title} subtitle={SUBTITLE}>
      <div className="space-y-6" aria-live="polite">
        {loadError && (
          <Card>
            <p role="alert" className="text-base text-red-800">
              The nomination page could not be loaded. Please refresh the page, or try again later.
            </p>
          </Card>
        )}
        {!loadError && !data && <Card><Spinner /></Card>}
        {data && <ElectionBody data={data} thankYou={thankYou} onSubmitted={async (r) => {
          setThankYou(r.alreadySubmitted ? 'You have already submitted a nomination. Here it is.' : r.thankYouMessage);
          await load();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }} />}
      </div>
    </ElectionPageShell>
  );
}

function ElectionBody({
  data,
  thankYou,
  onSubmitted,
}: {
  data: ElectionsResponse;
  thankYou: string | null;
  onSubmitted: (r: { thankYouMessage: string; alreadySubmitted?: boolean }) => void;
}) {
  const { election, viewer, nomination, posts = [] } = data;
  const commissionerLink = viewer?.isCommissioner ? (
    <Card className="border-primary-blue/30">
      <p className="text-base text-text-dark">
        You are an Election Commissioner.{' '}
        <Link href="/elections/review" className="font-semibold text-primary-blue underline hover:text-primary-saffron">
          Review nominations
        </Link>
      </p>
    </Card>
  ) : null;

  if (!data.enabled || !election) {
    return (
      <>
        <Card>
          <p className="text-base text-text-dark">Nominations are not open on the website at the moment.</p>
        </Card>
        {commissionerLink}
      </>
    );
  }

  const candidatesLink = election.candidatesPublished ? (
    <Card>
      <p className="text-base text-text-dark">
        The candidates have been announced.{' '}
        <Link href="/elections/candidates" className="font-semibold text-primary-blue underline hover:text-primary-saffron">
          Meet the candidates
        </Link>
      </p>
    </Card>
  ) : null;

  const contact = (
    <a href={`mailto:${election.commissionersEmail}`} className="font-semibold text-primary-blue underline hover:text-primary-saffron">
      {election.commissionersEmail}
    </a>
  );

  const intro = election.intro ? (
    <Card>
      <p className="whitespace-pre-line text-base text-text-dark leading-relaxed">{election.intro}</p>
    </Card>
  ) : null;

  let main: React.ReactNode;
  if (nomination) {
    main = <SubmittedNomination nomination={nomination} thankYou={thankYou} contact={contact} />;
  } else if (viewer?.registrationStatus && viewer.registrationStatus !== 'complete') {
    main = (
      <Card>
        <p className="text-base text-text-dark">
          Please finish your member registration before nominating yourself.{' '}
          <Link href="/join" className="font-semibold text-primary-blue underline hover:text-primary-saffron">
            Complete registration
          </Link>
        </p>
      </Card>
    );
  } else if (election.completed) {
    main = (
      <Card>
        <h2 className="text-lg font-bold text-text-dark mb-2">This election is complete</h2>
        <p className="text-base text-text-dark">Nominations are closed. Thank you to everyone who took part.</p>
      </Card>
    );
  } else if (election.window === 'not_open') {
    main = (
      <Card>
        <h2 className="text-lg font-bold text-text-dark mb-2">Nominations are not open yet</h2>
        <p className="text-base text-text-dark">
          Nominations open at <strong>{election.opensAtText}</strong> and close at <strong>{election.closesAtText}</strong> (Toronto time).
        </p>
      </Card>
    );
  } else if (election.window === 'closed') {
    main = (
      <Card>
        <h2 className="text-lg font-bold text-text-dark mb-2">Nominations are closed</h2>
        <p className="text-base text-text-dark">
          Nominations closed at <strong>{election.closesAtText}</strong> (Toronto time). They were open from {election.opensAtText}.
        </p>
      </Card>
    );
  } else if (posts.length === 0) {
    main = (
      <Card>
        <p className="text-base text-text-dark">Nominations are not ready yet. Please check back soon.</p>
      </Card>
    );
  } else if (!viewer?.isVoter) {
    main = (
      <Card>
        <p role="alert" className="text-base text-text-dark">
          {NOT_A_VOTER_MESSAGE}
        </p>
        <p className="mt-3 text-base text-text-dark">Election Commissioners: {contact}</p>
      </Card>
    );
  } else {
    main = (
      <Card>
        <p className="mb-6 text-sm text-text-medium">
          Nominations close at <strong className="text-text-dark">{election.closesAtText}</strong> (Toronto time). You can submit one nomination.
        </p>
        <NominationForm electionId={election.id} posts={posts} fullName={viewer.fullName ?? ''} email={viewer.email ?? ''} onSubmitted={onSubmitted} />
      </Card>
    );
  }

  return (
    <>
      {candidatesLink}
      {intro}
      {main}
      {commissionerLink}
    </>
  );
}

function SubmittedNomination({ nomination, thankYou, contact }: { nomination: MyNomination; thankYou: string | null; contact: React.ReactNode }) {
  return (
    <>
      {thankYou && (
        <div role="status" className="rounded-2xl border border-green-200 bg-green-50 p-5 text-base text-green-900">
          <p className="font-semibold">{thankYou}</p>
          <p className="mt-1 text-sm">A copy has been emailed to you.</p>
        </div>
      )}
      <Card>
        <h2 className="text-lg font-bold text-text-dark">Your nomination</h2>
        <p className="mt-1 text-sm text-text-medium">
          Submitted {nomination.submittedAtToronto}. Changes or withdrawals go through the Election Commissioners: {contact}.
        </p>

        <div className="mt-6 flex flex-col sm:flex-row gap-6">
          {/* eslint-disable-next-line @next/next/no-img-element -- private photo served by an access-checked route */}
          <img src={nomination.photoUrl} alt={`Photo of ${nomination.ballotName}`} className="h-36 w-36 rounded-xl object-cover border border-slate-200" />
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-base sm:grid-cols-2">
            <Item label="Position" value={nomination.postTitle} />
            <Item label="Name on ballot" value={nomination.ballotName} />
            <Item label="Full name" value={nomination.fullName} />
            <Item label="Email" value={nomination.email} />
            <Item label="Phone (Commissioners only)" value={nomination.phone} />
            <Item label="City or area" value={nomination.city} />
          </dl>
        </div>

        <h3 className="mt-6 mb-1 text-base font-semibold text-text-dark">About you</h3>
        <ProfileText>{nomination.about}</ProfileText>
        <h3 className="mt-4 mb-1 text-base font-semibold text-text-dark">What you would like to work on for ABCC</h3>
        <ProfileText>{nomination.goals}</ProfileText>
        <p className="mt-4 text-sm text-text-medium">You confirmed all the declarations.</p>
      </Card>
    </>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-text-medium">{label}</dt>
      <dd className="font-medium text-text-dark break-words">{value}</dd>
    </div>
  );
}
