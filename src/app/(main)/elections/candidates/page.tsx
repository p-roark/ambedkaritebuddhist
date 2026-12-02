'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Card, ElectionPageShell, ProfileText, Spinner } from '@/components/elections/page-shell';

type Candidate = { id: string; postTitle: string; ballotName: string; city: string; about: string; goals: string; photoUrl: string };
type CandidatesResponse = { published: boolean; election: { title: string } | null; candidates: Candidate[] };

export default function CandidatesPage() {
  const { status } = useSession();
  const router = useRouter();
  const [data, setData] = useState<CandidatesResponse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (status === 'loading') return;
    const callback = `/auth/login?callbackUrl=${encodeURIComponent('/elections/candidates')}`;
    if (status === 'unauthenticated') {
      router.replace(callback);
      return;
    }
    void (async () => {
      const res = await fetch('/api/elections/candidates', { cache: 'no-store' });
      if (res.status === 401) return router.replace(callback);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? 'The candidates could not be loaded.');
        return;
      }
      setData((await res.json()) as CandidatesResponse);
    })().catch(() => setError('The candidates could not be loaded.'));
  }, [status, router]);

  const posts = data ? [...new Set(data.candidates.map((c) => c.postTitle))] : [];

  return (
    <ElectionPageShell title="Meet the candidates" subtitle={data?.election?.title} wide>
      <div className="space-y-6" aria-live="polite">
        {error && (
          <Card>
            <p role="alert" className="text-base text-red-800">{error}</p>
          </Card>
        )}
        {!error && !data && <Card><Spinner /></Card>}
        {data && !data.published && (
          <Card>
            <p className="text-base text-text-dark">
              Candidates have not been announced yet. The Election Commissioners will publish them once eligibility is confirmed.{' '}
              <Link href="/elections" className="font-semibold text-primary-blue underline hover:text-primary-saffron">Back to the election page</Link>
            </p>
          </Card>
        )}
        {data?.published &&
          posts.map((post) => (
            <section key={post} aria-labelledby={`post-${post}`}>
              {posts.length > 1 && (
                <h2 id={`post-${post}`} className="mb-4 text-xl font-bold text-text-dark">{post}</h2>
              )}
              <ul className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {data.candidates
                  .filter((c) => c.postTitle === post)
                  .map((c) => (
                    <li key={c.id}>
                      <article className="h-full bg-white rounded-2xl border border-background-gray shadow-sm p-5 sm:p-6" aria-labelledby={`cand-${c.id}`}>
                        <div className="flex items-center gap-4">
                          {/* eslint-disable-next-line @next/next/no-img-element -- access-checked photo route */}
                          <img src={c.photoUrl} alt={`Photo of ${c.ballotName}`} className="h-24 w-24 shrink-0 rounded-xl object-cover border border-slate-200" />
                          <div>
                            <h3 id={`cand-${c.id}`} className="text-lg font-bold text-text-dark">{c.ballotName}</h3>
                            <p className="text-sm text-text-medium">{c.city}</p>
                            {posts.length === 1 && <p className="text-sm text-text-medium">{c.postTitle}</p>}
                          </div>
                        </div>
                        <h4 className="mt-4 mb-1 text-base font-semibold text-text-dark">About</h4>
                        <ProfileText>{c.about}</ProfileText>
                        <h4 className="mt-4 mb-1 text-base font-semibold text-text-dark">What they would like to work on for ABCC</h4>
                        <ProfileText>{c.goals}</ProfileText>
                      </article>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        {data?.published && data.candidates.length === 0 && (
          <Card><p className="text-base text-text-dark">No candidates are listed.</p></Card>
        )}
      </div>
    </ElectionPageShell>
  );
}
