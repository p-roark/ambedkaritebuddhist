'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Card, ElectionPageShell, ProfileText, Spinner } from '@/components/elections/page-shell';
import { NOMINATION_STATUSES, type ElectionWindow, type NominationStatus } from '@/lib/elections';
import { EDIT_FIELD_LABELS, EditNominationForm } from '@/components/elections/edit-nomination-form';

type ReviewNomination = {
  id: string;
  postId: string;
  postTitle: string;
  fullName: string;
  email: string;
  ballotName: string;
  phone: string;
  city: string;
  about: string;
  goals: string;
  status: NominationStatus;
  commissionerNote: string | null;
  statusUpdatedBy: string | null;
  statusUpdatedAtToronto: string | null;
  submittedAtToronto: string;
  declarationsVersion: string;
  photoUrl: string;
};
type ReviewResponse = {
  elections: Array<{ id: string; title: string; status: string }>;
  election: {
    id: string;
    title: string;
    opensAtText: string;
    closesAtText: string;
    status: string;
    window: ElectionWindow;
    completedAtToronto: string | null;
    completedBy: string | null;
    completionNote: string | null;
    candidatesPublishedAt: string | null;
    candidatesPublishedAtToronto: string | null;
    candidatesPublishedBy: string | null;
  } | null;
  posts?: Array<{ id: string; title: string }>;
  nominations: ReviewNomination[];
};
type LogEntry = {
  id: string;
  action: string;
  actorEmail: string;
  actorRole: string;
  details: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
  atToronto: string;
};

const STATUS_STYLES: Record<NominationStatus, string> = {
  submitted: 'bg-blue-50 text-blue-800 border-blue-200',
  eligible: 'bg-green-50 text-green-800 border-green-200',
  not_eligible: 'bg-red-50 text-red-800 border-red-200',
  withdrawn: 'bg-slate-100 text-slate-700 border-slate-300',
};

const ACTION_LABELS: Record<string, string> = {
  nomination_submitted: 'Nomination submitted',
  status_changed: 'Status changed',
  note_changed: 'Note changed',
  details_edited: 'Details edited by a Commissioner',
};

const buttonClass =
  'inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-sm font-semibold border transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-saffron';

export default function ReviewPage() {
  return (
    <Suspense>
      <Review />
    </Suspense>
  );
}

function Review() {
  const { status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [electionId, setElectionId] = useState<string | null>(null);
  const [data, setData] = useState<ReviewResponse | null>(null);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get('nomination'));
  const [filter, setFilter] = useState<NominationStatus | 'all'>('all');

  const fetchReview = useCallback(async (id: string | null): Promise<ReviewResponse | null> => {
    const res = await fetch(`/api/elections/review${id ? `?electionId=${encodeURIComponent(id)}` : ''}`, { cache: 'no-store' });
    if (res.status === 401) {
      router.replace(`/auth/login?callbackUrl=${encodeURIComponent('/elections/review')}`);
      return null;
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error ?? 'The nominations could not be loaded.');
    }
    return (await res.json()) as ReviewResponse;
  }, [router]);

  const reload = useCallback(
    () =>
      fetchReview(electionId).then(
        (d) => d && setData(d),
        (e: Error) => setError(e.message),
      ),
    [fetchReview, electionId],
  );

  useEffect(() => {
    if (status === 'loading') return;
    if (status === 'unauthenticated') {
      router.replace(`/auth/login?callbackUrl=${encodeURIComponent('/elections/review')}`);
      return;
    }
    fetchReview(electionId).then(
      (d) => d && setData(d),
      (e: Error) => setError(e.message),
    );
  }, [status, router, fetchReview, electionId]);

  const election = data?.election;
  const selected = data?.nominations.find((n) => n.id === selectedId) ?? null;
  const shown = data?.nominations.filter((n) => filter === 'all' || n.status === filter) ?? [];
  const counts = (data?.nominations ?? []).reduce<Record<string, number>>((acc, n) => ({ ...acc, [n.status]: (acc[n.status] ?? 0) + 1 }), {});
  const query = election ? `?electionId=${encodeURIComponent(election.id)}` : '';

  return (
    <ElectionPageShell title="Review nominations" subtitle="Election Commissioners only. Phone numbers and notes are never shown to members." wide>
      <div className="space-y-6">
        {error && (
          <Card>
            <p role="alert" className="text-base text-red-800">{error}</p>
          </Card>
        )}
        {!error && !data && <Card><Spinner /></Card>}
        {data && !election && <Card><p className="text-base">There are no elections yet.</p></Card>}

        {data && election && (
          <>
            <Card>
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  {data.elections.length > 1 ? (
                    <div>
                      <label htmlFor="review-election" className="block text-sm font-medium text-slate-700 mb-1">Election</label>
                      <select
                        id="review-election"
                        value={election.id}
                        onChange={(e) => {
                          setSelectedId(null);
                          setElectionId(e.target.value);
                        }}
                        className="px-3 py-2 border border-slate-300 rounded-xl text-base bg-white"
                      >
                        {data.elections.map((e) => (
                          <option key={e.id} value={e.id}>{e.title}{e.status !== 'active' ? ` (${e.status})` : ''}</option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <h2 className="text-lg font-bold text-text-dark">{election.title}</h2>
                  )}
                  <p className="mt-2 text-sm text-text-medium">
                    {election.status === 'completed' ? (
                      <strong className="text-green-800">Election complete</strong>
                    ) : (
                      <>Nominations {election.window === 'open' ? 'are open' : election.window === 'closed' ? 'closed' : 'open'}</>
                    )}{' '}
                    · {election.opensAtText} to {election.closesAtText} (Toronto time)
                  </p>
                  <p className="mt-1 text-sm text-text-dark">
                    {data.nominations.length} nomination{data.nominations.length === 1 ? '' : 's'}
                    {(Object.keys(NOMINATION_STATUSES) as NominationStatus[])
                      .filter((s) => counts[s])
                      .map((s) => ` · ${counts[s]} ${NOMINATION_STATUSES[s].toLowerCase()}`)
                      .join('')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a href={`/api/elections/review/export${query}`} className={`${buttonClass} bg-white border-primary-blue text-primary-blue hover:bg-blue-50`}>
                    Export CSV
                  </a>
                  <a href={`/api/elections/review/photos${query}`} className={`${buttonClass} bg-white border-primary-blue text-primary-blue hover:bg-blue-50`}>
                    Download all photos (ZIP)
                  </a>
                  <a href={`/api/elections/review/photos${query}${query ? '&' : '?'}status=eligible`} className={`${buttonClass} bg-white border-primary-blue text-primary-blue hover:bg-blue-50`}>
                    Eligible photos only
                  </a>
                </div>
              </div>
              <PublishControl
                electionId={election.id}
                publishedAtToronto={election.candidatesPublishedAtToronto}
                publishedBy={election.candidatesPublishedBy}
                eligibleCount={counts.eligible ?? 0}
                onChanged={reload}
              />
              <CompleteControl
                electionId={election.id}
                status={election.status}
                windowState={election.window}
                completedAtToronto={election.completedAtToronto}
                completedBy={election.completedBy}
                completionNote={election.completionNote}
                onChanged={reload}
              />
            </Card>

            <Card className="!p-0 sm:!p-0 md:!p-0 overflow-hidden">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-4">
                <span className="text-sm font-medium text-slate-700" id="filter-label">Show:</span>
                {(['all', ...Object.keys(NOMINATION_STATUSES)] as Array<NominationStatus | 'all'>).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={filter === s}
                    onClick={() => setFilter(s)}
                    className={`px-3 py-1.5 rounded-full text-sm font-medium border focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-blue ${
                      filter === s ? 'bg-primary-blue text-white border-primary-blue' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {s === 'all' ? 'All' : NOMINATION_STATUSES[s]} ({s === 'all' ? data.nominations.length : counts[s] ?? 0})
                  </button>
                ))}
              </div>
              {shown.length === 0 ? (
                <p className="p-6 text-base text-text-medium">No nominations{filter !== 'all' ? ' with this status' : ' yet'}.</p>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {shown.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(n.id)}
                        aria-current={selectedId === n.id ? 'true' : undefined}
                        className={`w-full text-left p-4 flex gap-4 items-center hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-blue ${selectedId === n.id ? 'bg-blue-50' : ''}`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- access-checked photo route */}
                        <img src={n.photoUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover border border-slate-200" loading="lazy" />
                        <div className="min-w-0 flex-1 grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-4">
                          <div className="min-w-0">
                            <p className="font-semibold text-text-dark truncate">{n.ballotName}</p>
                            <p className="text-sm text-text-medium truncate">{n.fullName}</p>
                          </div>
                          <div className="min-w-0 text-sm">
                            <p className="truncate">{n.email}</p>
                            <p className="text-text-medium">{n.phone}</p>
                          </div>
                          <div className="text-sm text-text-medium">
                            <p>{n.city}</p>
                            <p>{n.submittedAtToronto}</p>
                          </div>
                          <div>
                            <StatusBadge status={n.status} />
                          </div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {selected && <NominationDetail key={selected.id} nomination={selected} posts={data?.posts ?? []} canEdit={data?.election?.status !== 'completed' && data?.election?.status !== 'archived'} onChanged={reload} onClose={() => setSelectedId(null)} />}

            <p className="text-sm text-text-medium">
              <Link href="/elections" className="text-primary-blue underline">Back to the election page</Link>
            </p>
          </>
        )}
      </div>
    </ElectionPageShell>
  );
}

function StatusBadge({ status }: { status: NominationStatus }) {
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full border text-xs font-semibold ${STATUS_STYLES[status] ?? ''}`}>
      {NOMINATION_STATUSES[status] ?? status}
    </span>
  );
}

function PublishControl({
  electionId,
  publishedAtToronto,
  publishedBy,
  eligibleCount,
  onChanged,
}: {
  electionId: string;
  publishedAtToronto: string | null;
  publishedBy: string | null;
  eligibleCount: number;
  onChanged: () => Promise<unknown>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const published = Boolean(publishedAtToronto);

  const run = async (publish: boolean) => {
    setBusy(true);
    setMessage('');
    const res = await fetch('/api/elections/review/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ electionId, publish }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    setConfirming(false);
    if (!res.ok) {
      setMessage(body.error ?? 'That did not work. Please try again.');
      return;
    }
    setMessage(publish ? 'Candidates published. Members can now see them.' : 'Candidates hidden from members.');
    await onChanged();
  };

  return (
    <div className="mt-6 rounded-xl border border-slate-200 bg-background-light p-4">
      <h3 className="text-base font-bold text-text-dark">Publish candidates</h3>
      {published ? (
        <p className="mt-1 text-sm text-text-dark">
          Published {publishedAtToronto} by {publishedBy}. Signed-in members see the {eligibleCount} Eligible candidate{eligibleCount === 1 ? '' : 's'} on the{' '}
          <Link href="/elections/candidates" className="text-primary-blue underline">Candidates page</Link>. Changing a status changes what they see.
        </p>
      ) : (
        <p className="mt-1 text-sm text-text-dark">
          Nothing is visible to members yet. Publishing shows the ballot name, city, profile and photo of the {eligibleCount} Eligible candidate{eligibleCount === 1 ? '' : 's'} to signed-in members. Phone numbers, emails and notes stay private.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className={`${buttonClass} ${published ? 'bg-white border-slate-400 text-slate-800 hover:bg-slate-50' : 'bg-primary-blue border-primary-blue text-white hover:bg-primary-blue/90'}`}
          >
            {published ? 'Hide candidates from members' : 'Publish candidates'}
          </button>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => run(!published)} className={`${buttonClass} bg-primary-blue border-primary-blue text-white hover:bg-primary-blue/90 disabled:opacity-60`}>
              {busy ? 'Working…' : published ? 'Yes, hide them' : `Yes, publish ${eligibleCount} candidate${eligibleCount === 1 ? '' : 's'}`}
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={`${buttonClass} bg-white border-slate-300 text-slate-700 hover:bg-slate-50`}>
              Cancel
            </button>
          </>
        )}
      </div>
      {message && <p role="status" className="mt-2 text-sm text-text-dark">{message}</p>}
    </div>
  );
}

function CompleteControl({
  electionId,
  status,
  windowState,
  completedAtToronto,
  completedBy,
  completionNote,
  onChanged,
}: {
  electionId: string;
  status: string;
  windowState: ElectionWindow;
  completedAtToronto: string | null;
  completedBy: string | null;
  completionNote: string | null;
  onChanged: () => Promise<unknown>;
}) {
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (status === 'completed') {
    return (
      <div className="mt-4 rounded-xl border border-green-200 bg-green-50 p-4">
        <h3 className="text-base font-bold text-green-900">Election complete</h3>
        <p className="mt-1 text-sm text-green-900">
          Completed {completedAtToronto} by {completedBy}.
        </p>
        {completionNote && (
          <>
            <p className="mt-3 text-sm font-semibold text-green-900">Note (admins and Commissioners only)</p>
            <p className="mt-1 whitespace-pre-line text-sm text-green-900">{completionNote}</p>
          </>
        )}
      </div>
    );
  }
  if (status !== 'active') return null;

  const submit = async () => {
    setBusy(true);
    setError('');
    const res = await fetch('/api/elections/review/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ electionId, note }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) {
      setConfirming(false);
      setError(body.error ?? 'That did not work. Please try again.');
      return;
    }
    await onChanged();
  };

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-background-light p-4">
      <h3 className="text-base font-bold text-text-dark">Complete the election</h3>
      <p className="mt-1 text-sm text-text-dark">
        When the election is over, complete it here. No more nominations are accepted. Records, exports and the published Candidates page stay available. Members only see that the election is complete; the note is for admins and Commissioners.
      </p>
      {windowState === 'open' && (
        <p className="mt-2 text-sm font-semibold text-amber-800">Nominations are still open. Completing now closes them early.</p>
      )}
      <label htmlFor="complete-note" className="mt-3 block text-sm font-medium text-slate-700">
        Note<span className="text-red-700" aria-hidden="true"> *</span>
      </label>
      <textarea
        id="complete-note"
        rows={3}
        maxLength={2000}
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setConfirming(false);
        }}
        aria-required="true"
        aria-describedby="complete-note-hint"
        placeholder="e.g. Voting held on ElectionBuddy, Dec 10–14. Results certified Dec 15. Elected: …"
        className="mt-1 w-full px-3 py-2.5 border border-slate-300 rounded-xl text-base bg-white focus:outline-none focus:ring-2 focus:ring-primary-blue/30"
      />
      <p id="complete-note-hint" className="mt-1 text-sm text-text-medium">Recorded in the election log with your name and the time.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!confirming ? (
          <button
            type="button"
            disabled={!note.trim()}
            onClick={() => setConfirming(true)}
            className={`${buttonClass} bg-primary-blue border-primary-blue text-white hover:bg-primary-blue/90 disabled:opacity-50`}
          >
            Complete election
          </button>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={submit} className={`${buttonClass} bg-green-700 border-green-700 text-white hover:bg-green-800 disabled:opacity-60`}>
              {busy ? 'Completing…' : 'Yes, complete the election'}
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={`${buttonClass} bg-white border-slate-300 text-slate-700 hover:bg-slate-50`}>
              Cancel
            </button>
          </>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}

function NominationDetail({
  nomination,
  posts,
  canEdit,
  onChanged,
  onClose,
}: {
  nomination: ReviewNomination;
  posts: Array<{ id: string; title: string }>;
  canEdit: boolean;
  onChanged: () => Promise<unknown>;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [edited, setEdited] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [status, setStatus] = useState<NominationStatus>(nomination.status);
  const [note, setNote] = useState(nomination.commissionerNote ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [log, setLog] = useState<LogEntry[] | null>(null);

  useEffect(() => {
    headingRef.current?.focus();
    headingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  useEffect(() => {
    let alive = true;
    fetch(`/api/elections/review/nominations/${encodeURIComponent(nomination.id)}/log`, { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<{ entries: LogEntry[] }>) : { entries: [] }))
      .then((d) => alive && setLog(d.entries))
      .catch(() => alive && setLog([]));
    return () => {
      alive = false;
    };
  }, [nomination.id, nomination.status, nomination.commissionerNote, nomination.photoUrl, nomination.about, nomination.goals, nomination.ballotName, nomination.city, nomination.phone, nomination.postId]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    const res = await fetch(`/api/elections/review/nominations/${encodeURIComponent(nomination.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, note }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; changed?: boolean };
    setSaving(false);
    if (!res.ok) {
      setMessage(body.error ?? 'Could not save. Please try again.');
      return;
    }
    setMessage(body.changed ? 'Saved.' : 'No changes to save.');
    await onChanged();
  };

  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <h2 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-text-dark focus:outline-none">
          {nomination.ballotName}
        </h2>
        <div className="flex flex-wrap justify-end gap-2">
          {canEdit && !editing && (
            <button
              type="button"
              onClick={() => {
                setEditing(true);
                setEdited(false);
              }}
              className={`${buttonClass} bg-white border-primary-blue text-primary-blue hover:bg-primary-blue/5`}
            >
              Edit details
            </button>
          )}
          <button type="button" onClick={onClose} className={`${buttonClass} bg-white border-slate-300 text-slate-700 hover:bg-slate-50`}>
            Close
          </button>
        </div>
      </div>
      {edited && (
        <p role="status" className="mt-3 rounded-lg bg-green-50 p-3 text-sm text-green-900">
          Changes saved and recorded in the history.
        </p>
      )}
      {editing && (
        <EditNominationForm
          nomination={nomination}
          posts={posts}
          onCancel={() => setEditing(false)}
          onSaved={async () => {
            await onChanged();
            setEditing(false);
            setEdited(true);
          }}
        />
      )}

      <div className="mt-4 flex flex-col md:flex-row gap-6">
        <a href={nomination.photoUrl} target="_blank" rel="noopener" className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element -- access-checked photo route */}
          <img src={nomination.photoUrl} alt={`Photo of ${nomination.ballotName}`} className="h-48 w-48 rounded-xl object-cover border border-slate-200" />
          <span className="sr-only">Open full-size photo in a new tab</span>
        </a>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-base sm:grid-cols-2 flex-1">
          {[
            ['Position', nomination.postTitle],
            ['Full name (account)', nomination.fullName],
            ['Email', nomination.email],
            ['Phone', nomination.phone],
            ['City or area', nomination.city],
            ['Submitted', nomination.submittedAtToronto],
            ['Declarations', `All confirmed (${nomination.declarationsVersion})`],
            ['Status', NOMINATION_STATUSES[nomination.status]],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-sm text-text-medium">{k}</dt>
              <dd className="font-medium text-text-dark break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <h3 className="mt-6 mb-1 text-base font-semibold text-text-dark">About</h3>
      <ProfileText>{nomination.about}</ProfileText>
      <h3 className="mt-4 mb-1 text-base font-semibold text-text-dark">What they would like to work on for ABCC</h3>
      <ProfileText>{nomination.goals}</ProfileText>

      <form onSubmit={save} className="mt-6 rounded-xl border border-slate-200 bg-background-light p-4 space-y-4">
        <div>
          <label htmlFor="review-status" className="block text-sm font-medium text-slate-700 mb-1">Status</label>
          <select
            id="review-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as NominationStatus)}
            className="w-full sm:w-auto px-3 py-2.5 border border-slate-300 rounded-xl text-base bg-white focus:outline-none focus:ring-2 focus:ring-primary-blue/30"
          >
            {(Object.keys(NOMINATION_STATUSES) as NominationStatus[]).map((s) => (
              <option key={s} value={s}>{NOMINATION_STATUSES[s]}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="review-note" className="block text-sm font-medium text-slate-700 mb-1">Private note (Commissioners only)</label>
          <textarea
            id="review-note"
            rows={3}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-base bg-white focus:outline-none focus:ring-2 focus:ring-primary-blue/30"
          />
        </div>
        <div className="flex items-center gap-3">
          <button type="submit" disabled={saving} className={`${buttonClass} bg-primary-blue border-primary-blue text-white hover:bg-primary-blue/90 disabled:opacity-60`}>
            {saving ? 'Saving…' : 'Save status and note'}
          </button>
          {message && <p role="status" className="text-sm text-text-dark">{message}</p>}
        </div>
        {nomination.statusUpdatedBy && (
          <p className="text-sm text-text-medium">Last changed by {nomination.statusUpdatedBy} at {nomination.statusUpdatedAtToronto}.</p>
        )}
      </form>

      <details className="mt-6">
        <summary className="cursor-pointer text-base font-semibold text-primary-blue">History ({log ? log.length : '…'})</summary>
        {log && (
          <ol className="mt-3 space-y-2 text-sm">
            {log.map((entry) => (
              <li key={entry.id} className="rounded-lg border border-slate-200 p-3">
                <p className="font-medium text-text-dark">
                  {ACTION_LABELS[entry.action] ?? entry.action} · {entry.atToronto}
                </p>
                <p className="text-text-medium">
                  By {entry.actorEmail} ({entry.actorRole}){entry.ip ? ` from ${entry.ip}` : ''}
                </p>
                {'from' in entry.details && (
                  <p className="text-text-dark">
                    {NOMINATION_STATUSES[entry.details.from as NominationStatus] ?? String(entry.details.from)} →{' '}
                    {NOMINATION_STATUSES[entry.details.to as NominationStatus] ?? String(entry.details.to)}
                  </p>
                )}
                {'noteAfter' in entry.details && <p className="text-text-dark">Note: {String(entry.details.noteAfter ?? '(removed)')}</p>}
                {entry.action === 'details_edited' && <EditSummary details={entry.details} posts={posts} />}
              </li>
            ))}
          </ol>
        )}
      </details>
    </Card>
  );
}

/** One "details edited" history entry: the reason and what changed. */
function EditSummary({ details, posts }: { details: Record<string, unknown>; posts: Array<{ id: string; title: string }> }) {
  const changes = (details.changes ?? {}) as Record<string, { from: string; to: string }>;
  const postName = (id: string) => posts.find((p) => p.id === id)?.title ?? id;
  const short = (field: string, value: string) => {
    const text = field === 'postId' ? postName(value) : value;
    return text.length > 80 ? `${text.slice(0, 80)}…` : text;
  };
  return (
    <div className="mt-1 space-y-1 text-text-dark">
      <p>Reason: {String(details.reason ?? '')}</p>
      <ul className="list-disc pl-5">
        {Object.entries(changes).map(([field, change]) => (
          <li key={field}>
            {EDIT_FIELD_LABELS[field] ?? field}: “{short(field, change.from)}” → “{short(field, change.to)}”
          </li>
        ))}
        {details.photo ? <li>Photo replaced (the earlier photo is kept)</li> : null}
      </ul>
    </div>
  );
}
