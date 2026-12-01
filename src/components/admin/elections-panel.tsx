'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { DEFAULT_ELECTION, NOMINATION_STATUSES, type ElectionWindow, type NominationStatus } from '@/lib/elections';
import { useFeature } from '@/lib/use-feature';

type AdminPost = { id: string; title: string; description: string; seats: number };
type AdminElection = {
  id: string;
  title: string;
  intro: string;
  thankYouMessage: string;
  status: 'draft' | 'active' | 'completed' | 'archived';
  opensAtLocal: string;
  closesAtLocal: string;
  window: ElectionWindow;
  candidatesPublishedAt: string | null;
  completedAtToronto: string | null;
  completedBy: string | null;
  completionNote: string | null;
  posts: AdminPost[];
  nominationCounts: Partial<Record<NominationStatus, number>>;
};
type VoterRow = { id: string; name: string; email: string; registrationCompletedAt: string | null; approvedVoter: boolean };
type Commissioner = { userId: string; name: string; email: string; addedBy: string; addedAt: string };

const input = 'w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
const btnPrimary = 'px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-60';
const btnSecondary = 'px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-60';
const section = 'bg-white rounded-lg shadow p-6';
const STATUS_LABELS: Record<string, string> = { draft: 'Draft', active: 'Active', completed: 'Completed', archived: 'Archived' };

async function send(url: string, method: string, body?: unknown): Promise<{ ok: boolean; error?: string; data: Record<string, unknown> }> {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, error: typeof data.error === 'string' ? data.error : res.ok ? undefined : 'Something went wrong.', data };
}

/**
 * Dashboard → Elections (admins): set up the election and its positions,
 * choose the Election Commissioners, and keep the approved voters' list.
 * Candidate details are not shown here — they are for the Commissioners.
 */
export function ElectionsPanel({ onOpenEmailMembers }: { onOpenEmailMembers: () => void }) {
  const featureOn = useFeature('elections');
  const [elections, setElections] = useState<AdminElection[] | null>(null);
  const [voters, setVoters] = useState<VoterRow[]>([]);
  const [commissioners, setCommissioners] = useState<Commissioner[]>([]);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const [e, v, c] = await Promise.all([
      fetch('/api/admin/elections', { cache: 'no-store' }),
      fetch('/api/admin/voters', { cache: 'no-store' }),
      fetch('/api/admin/election-commissioners', { cache: 'no-store' }),
    ]);
    if (!e.ok || !v.ok || !c.ok) throw new Error('Failed to load elections');
    return {
      elections: ((await e.json()) as { elections: AdminElection[] }).elections,
      voters: ((await v.json()) as { members: VoterRow[] }).members,
      commissioners: ((await c.json()) as { commissioners: Commissioner[] }).commissioners,
    };
  }, []);

  const apply = useCallback(
    () =>
      load().then(
        (d) => {
          setElections(d.elections);
          setVoters(d.voters);
          setCommissioners(d.commissioners);
        },
        () => setError('Elections could not be loaded. Has the database migration run?'),
      ),
    [load],
  );

  useEffect(() => {
    load().then(
      (d) => {
        setElections(d.elections);
        setVoters(d.voters);
        setCommissioners(d.commissioners);
      },
      () => setError('Elections could not be loaded. Has the database migration run?'),
    );
  }, [load]);

  if (error) return <div className={section}><p role="alert" className="text-red-700">{error}</p></div>;
  if (!elections) return <div className={section}><p>Loading…</p></div>;

  const current =
    elections.find((e) => e.id === selectedId) ?? elections.find((e) => e.status === 'active') ?? elections[0] ?? null;
  const showCreate = creating || !current;

  return (
    <div className="space-y-6">
      {featureOn === false && (
        <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          The <strong>Board election nominations</strong> switch is off, so members can’t see the Elections page yet. Turn it on in the Features tab when the election is ready.
        </div>
      )}

      {elections.length > 0 && (
        <div className={`${section} flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between`}>
          <div className="sm:max-w-md w-full">
            <label htmlFor="election-picker" className="block text-sm font-medium text-gray-700 mb-1">Election</label>
            <select
              id="election-picker"
              className={input}
              value={showCreate ? '' : current?.id ?? ''}
              onChange={(e) => {
                setCreating(false);
                setSelectedId(e.target.value);
              }}
            >
              {showCreate && <option value="">New election (not saved yet)</option>}
              {elections.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title} · {STATUS_LABELS[e.status] ?? e.status}
                </option>
              ))}
            </select>
          </div>
          {!showCreate && (
            <button type="button" className={btnSecondary} onClick={() => setCreating(true)}>
              Start a new election
            </button>
          )}
        </div>
      )}

      {showCreate ? (
        <CreateElection
          template={elections[0] ?? null}
          onCreated={async (id) => {
            setCreating(false);
            setSelectedId(id);
            await apply();
          }}
          onCancel={elections.length > 0 ? () => setCreating(false) : undefined}
        />
      ) : (
        current && <ElectionSettings key={current.id} election={current} onChanged={apply} />
      )}
      {!showCreate && current && <Positions election={current} onChanged={apply} />}
      <Commissioners commissioners={commissioners} members={voters} onChanged={apply} />
      <Voters voters={voters} onChanged={apply} />

      <div className={section}>
        <h3 className="text-lg font-semibold text-gray-900">Announce nominations</h3>
        <p className="mt-1 text-sm text-gray-600">
          Use the <strong>Nominations are open</strong> template in Email Members. It is sent from the Member announcements address. Candidates’ copies and the Commissioners’ notices use the <strong>Elections</strong> address in Settings → Email.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} onClick={onOpenEmailMembers}>Go to Email Members</button>
          <Link href="/elections" className={btnSecondary}>View the Elections page</Link>
          <Link href="/elections/review" className={btnSecondary}>Commissioners’ review page</Link>
        </div>
      </div>

    </div>
  );
}

function CreateElection({
  template,
  onCreated,
  onCancel,
}: {
  /** Previous election to copy the wording and first position from (dates are left for you to set) */
  template: AdminElection | null;
  onCreated: (id: string) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const firstPost = template?.posts[0];
  const [form, setForm] = useState({
    title: template?.title ?? DEFAULT_ELECTION.title,
    intro: template?.intro ?? DEFAULT_ELECTION.intro,
    thankYouMessage: template?.thankYouMessage ?? DEFAULT_ELECTION.thankYouMessage,
    opensAtLocal: template ? '' : DEFAULT_ELECTION.opensAtLocal,
    closesAtLocal: template ? '' : DEFAULT_ELECTION.closesAtLocal,
    status: template ? 'draft' : 'active',
    postTitle: firstPost?.title ?? DEFAULT_ELECTION.post.title,
    postSeats: String(firstPost?.seats ?? DEFAULT_ELECTION.post.seats),
    postDescription: firstPost?.description ?? DEFAULT_ELECTION.post.description,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const set = (k: keyof typeof form, v: string) => setForm((p) => ({ ...p, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await send('/api/admin/elections', 'POST', {
      ...form,
      post: { title: form.postTitle, seats: Number(form.postSeats), description: form.postDescription },
    });
    setBusy(false);
    if (!r.ok) return setMessage(r.error ?? 'Could not create the election.');
    await onCreated(String(r.data.id ?? ''));
  };

  return (
    <form onSubmit={submit} className={section}>
      <h3 className="text-lg font-semibold text-gray-900">{template ? 'Start a new election' : 'Set up the election'}</h3>
      <p className="mt-1 text-sm text-gray-600">
        {template
          ? `Wording and first position copied from “${template.title}”. Update them and set the dates (Toronto time). It starts as Draft, so members don’t see it until you make it Active.`
          : 'Filled in with the Commissioners’ wording. Times are Toronto time.'}
      </p>
      <SettingsFields form={form} set={set} allowCompleted={false} />
      <fieldset className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <legend className="text-sm font-semibold text-gray-800 mb-2">First position</legend>
        <Field id="new-post-title" label="Title"><input id="new-post-title" className={input} value={form.postTitle} onChange={(e) => set('postTitle', e.target.value)} /></Field>
        <Field id="new-post-seats" label="Seats"><input id="new-post-seats" type="number" min={1} max={50} className={input} value={form.postSeats} onChange={(e) => set('postSeats', e.target.value)} /></Field>
        <Field id="new-post-desc" label="Description"><input id="new-post-desc" className={input} value={form.postDescription} onChange={(e) => set('postDescription', e.target.value)} /></Field>
      </fieldset>
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" disabled={busy} className={btnPrimary}>{busy ? 'Creating…' : 'Create election'}</button>
        {onCancel && <button type="button" onClick={onCancel} className={btnSecondary}>Cancel</button>}
        {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
      </div>
    </form>
  );
}

type SettingsForm = { title: string; intro: string; thankYouMessage: string; opensAtLocal: string; closesAtLocal: string; status: string };

function SettingsFields<T extends SettingsForm>({ form, set, allowCompleted }: { form: T; set: (k: keyof T, v: string) => void; allowCompleted: boolean }) {
  return (
    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field id="el-title" label="Page title" wide><input id="el-title" className={input} value={form.title} onChange={(e) => set('title', e.target.value)} /></Field>
      <Field id="el-intro" label="Page text" wide><textarea id="el-intro" rows={3} className={input} value={form.intro} onChange={(e) => set('intro', e.target.value)} /></Field>
      <Field id="el-thanks" label="Message after submitting" wide><input id="el-thanks" className={input} value={form.thankYouMessage} onChange={(e) => set('thankYouMessage', e.target.value)} /></Field>
      <Field id="el-opens" label="Nominations open (Toronto time)"><input id="el-opens" type="datetime-local" className={input} value={form.opensAtLocal} onChange={(e) => set('opensAtLocal', e.target.value)} /></Field>
      <Field id="el-closes" label="Nominations close (Toronto time, to the end of that minute)"><input id="el-closes" type="datetime-local" className={input} value={form.closesAtLocal} onChange={(e) => set('closesAtLocal', e.target.value)} /></Field>
      <Field id="el-status" label="Status">
        <select id="el-status" className={input} value={form.status} onChange={(e) => set('status', e.target.value)}>
          <option value="draft">Draft (hidden from members)</option>
          <option value="active">{allowCompleted ? 'Active (reopen: clears the completion)' : 'Active (shown on the Elections page)'}</option>
          {allowCompleted && <option value="completed">Completed (by the Commissioners)</option>}
          <option value="archived">Archived (hidden from members)</option>
        </select>
      </Field>
    </div>
  );
}

function ElectionSettings({ election, onChanged }: { election: AdminElection; onChanged: () => Promise<unknown> }) {
  const [form, setForm] = useState<SettingsForm>({
    title: election.title,
    intro: election.intro,
    thankYouMessage: election.thankYouMessage,
    opensAtLocal: election.opensAtLocal,
    closesAtLocal: election.closesAtLocal,
    status: election.status,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const set = (k: keyof SettingsForm, v: string) => setForm((p) => ({ ...p, [k]: v }));
  const total = Object.values(election.nominationCounts).reduce((a, b) => a + (b ?? 0), 0);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await send(`/api/admin/elections/${election.id}`, 'PUT', form);
    setBusy(false);
    setMessage(r.ok ? 'Saved.' : r.error ?? 'Could not save.');
    if (r.ok) await onChanged();
  };

  const remove = async () => {
    const r = await send(`/api/admin/elections/${election.id}`, 'DELETE');
    if (!r.ok) return setMessage(r.error ?? 'Could not delete.');
    await onChanged();
  };

  return (
    <form onSubmit={save} className={section}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-semibold text-gray-900">Election</h3>
        <p className="text-sm text-gray-700">
          {election.status === 'completed' ? <strong className="text-green-800">Complete · </strong> : null}
          Nominations {election.window === 'open' ? <strong className="text-green-700">open now</strong> : election.window === 'closed' ? 'closed' : 'not open yet'}
          {' · '}
          {total} received
          {(Object.keys(NOMINATION_STATUSES) as NominationStatus[])
            .filter((s) => election.nominationCounts[s])
            .map((s) => ` · ${election.nominationCounts[s]} ${NOMINATION_STATUSES[s].toLowerCase()}`)
            .join('')}
          {election.candidatesPublishedAt ? ' · candidates published' : ''}
        </p>
      </div>
      {election.status === 'completed' && (
        <div className="mt-4 rounded-md border border-green-200 bg-green-50 p-4 text-sm text-green-900">
          <p>
            <strong>Completed</strong> {election.completedAtToronto} by {election.completedBy}. No more nominations are accepted.
          </p>
          {election.completionNote && (
            <>
              <p className="mt-2 font-semibold">Commissioners’ note (internal)</p>
              <p className="mt-1 whitespace-pre-line">{election.completionNote}</p>
            </>
          )}
          <p className="mt-2 text-green-800">
            Members see that the election is complete, and the Candidates page if it was published. Set the status to Archived to hide it, or start a new election.
          </p>
        </div>
      )}
      <SettingsFields form={form} set={set} allowCompleted={election.status === 'completed'} />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={btnPrimary}>{busy ? 'Saving…' : 'Save election'}</button>
        {total === 0 && <button type="button" onClick={remove} className={btnSecondary}>Delete (no nominations yet)</button>}
        {message && <p role="status" className="text-sm text-gray-800">{message}</p>}
      </div>
      <p className="mt-3 text-xs text-gray-500">Every change here is recorded in the election log. If you change the closing time, update the page text to match.</p>
    </form>
  );
}

function Positions({ election, onChanged }: { election: AdminElection; onChanged: () => Promise<unknown> }) {
  const [draft, setDraft] = useState({ title: '', seats: '1', description: '' });
  const [message, setMessage] = useState('');

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await send(`/api/admin/elections/${election.id}/posts`, 'POST', { ...draft, seats: Number(draft.seats) });
    if (!r.ok) return setMessage(r.error ?? 'Could not add.');
    setDraft({ title: '', seats: '1', description: '' });
    setMessage('');
    await onChanged();
  };
  const remove = async (postId: string) => {
    const r = await send(`/api/admin/elections/${election.id}/posts/${postId}`, 'DELETE');
    setMessage(r.ok ? '' : r.error ?? 'Could not remove.');
    if (r.ok) await onChanged();
  };

  return (
    <div className={section}>
      <h3 className="text-lg font-semibold text-gray-900">Positions</h3>
      <p className="mt-1 text-sm text-gray-600">With one position, members aren’t asked to choose. Use that for the Board election: one position such as <strong>Board member</strong> with 5 seats (the Board chooses its officers). With several positions, members pick one (one nomination per member).</p>
      {election.posts.length === 0 && (
        <p role="alert" className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          This election has no positions, so members can’t nominate. Add one, for example <strong>Board member</strong> with 5 seats.
        </p>
      )}
      <ul className="mt-3 divide-y divide-gray-200 border border-gray-200 rounded-md">
        {election.posts.length === 0 && <li className="p-3 text-sm text-gray-600">No positions yet.</li>}
        {election.posts.map((p) => (
          <li key={p.id} className="p-3 flex items-center justify-between gap-3 text-sm">
            <span><strong>{p.title}</strong> · {p.seats} seat{p.seats === 1 ? '' : 's'}{p.description ? ` · ${p.description}` : ''}</span>
            <button type="button" onClick={() => remove(p.id)} className="text-red-700 hover:underline">Remove</button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_3fr_auto] sm:items-end">
        <Field id="post-title" label="Title"><input id="post-title" className={input} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
        <Field id="post-seats" label="Seats"><input id="post-seats" type="number" min={1} max={50} className={input} value={draft.seats} onChange={(e) => setDraft({ ...draft, seats: e.target.value })} /></Field>
        <Field id="post-desc" label="Description (optional)"><input id="post-desc" className={input} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
        <button type="submit" className={btnSecondary}>Add position</button>
      </form>
      {message && <p role="alert" className="mt-2 text-sm text-red-700">{message}</p>}
    </div>
  );
}

function Commissioners({ commissioners, members, onChanged }: { commissioners: Commissioner[]; members: VoterRow[]; onChanged: () => Promise<unknown> }) {
  const [pick, setPick] = useState('');
  const [message, setMessage] = useState('');
  const options = members.filter((m) => !commissioners.some((c) => c.userId === m.id));

  const add = async () => {
    if (!pick) return;
    const r = await send('/api/admin/election-commissioners', 'POST', { userId: pick });
    setMessage(r.ok ? '' : r.error ?? 'Could not add.');
    if (r.ok) {
      setPick('');
      await onChanged();
    }
  };
  const remove = async (userId: string) => {
    const r = await send(`/api/admin/election-commissioners?userId=${encodeURIComponent(userId)}`, 'DELETE');
    setMessage(r.ok ? '' : r.error ?? 'Could not remove.');
    if (r.ok) await onChanged();
  };

  return (
    <div className={section}>
      <h3 className="text-lg font-semibold text-gray-900">Election Commissioners</h3>
      <p className="mt-1 text-sm text-gray-600">
        Only these members can open the review page, see phone numbers and notes, export, and publish candidates. Being an admin is not enough.
      </p>
      <ul className="mt-3 divide-y divide-gray-200 border border-gray-200 rounded-md">
        {commissioners.length === 0 && <li className="p-3 text-sm text-gray-600">No Commissioners yet.</li>}
        {commissioners.map((c) => (
          <li key={c.userId} className="p-3 flex items-center justify-between gap-3 text-sm">
            <span><strong>{c.name}</strong> · {c.email}</span>
            <button type="button" onClick={() => remove(c.userId)} className="text-red-700 hover:underline">Remove</button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-col sm:flex-row gap-2 sm:items-end">
        <Field id="commissioner-pick" label="Add a member">
          <select id="commissioner-pick" className={input} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Choose a member…</option>
            {options.map((m) => (
              <option key={m.id} value={m.id}>{m.name} ({m.email})</option>
            ))}
          </select>
        </Field>
        <button type="button" onClick={add} disabled={!pick} className={btnSecondary}>Add Commissioner</button>
      </div>
      {message && <p role="alert" className="mt-2 text-sm text-red-700">{message}</p>}
    </div>
  );
}

function Voters({ voters, onChanged }: { voters: VoterRow[]; onChanged: () => Promise<unknown> }) {
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmAll, setConfirmAll] = useState(false);
  const registered = voters.filter((v) => v.registrationCompletedAt);
  const approved = voters.filter((v) => v.approvedVoter);
  const toApprove = registered.filter((v) => !v.approvedVoter).length;
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return voters.filter((v) => !q || v.name.toLowerCase().includes(q) || v.email.toLowerCase().includes(q));
  }, [voters, search]);

  const update = async (body: unknown, done: (changed: number) => string) => {
    setBusy(true);
    const r = await send('/api/admin/voters', 'PATCH', body);
    setBusy(false);
    setConfirmAll(false);
    setMessage(r.ok ? done(Number(r.data.changed ?? 0)) : r.error ?? 'Could not update.');
    if (r.ok) await onChanged();
  };

  return (
    <div className={section}>
      <h3 className="text-lg font-semibold text-gray-900">Approved voters’ list</h3>
      <p className="mt-1 text-sm text-gray-600">
        Only approved voters can nominate themselves. {approved.length} of {voters.length} active members are approved; {registered.length} have completed registration.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!confirmAll ? (
          <button type="button" disabled={busy || toApprove === 0} onClick={() => setConfirmAll(true)} className={btnPrimary}>
            Approve all registered members ({toApprove})
          </button>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => update({ approveAllRegistered: true }, (n) => `Approved ${n} member${n === 1 ? '' : 's'}.`)} className={btnPrimary}>
              Yes, approve {toApprove}
            </button>
            <button type="button" onClick={() => setConfirmAll(false)} className={btnSecondary}>Cancel</button>
          </>
        )}
        {message && <p role="status" className="text-sm text-gray-800">{message}</p>}
      </div>

      <div className="mt-4">
        <label htmlFor="voter-search" className="block text-sm font-medium text-gray-700 mb-1">Find a member</label>
        <input id="voter-search" type="search" className={`${input} sm:max-w-sm`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or email" />
      </div>
      <div className="mt-3 max-h-96 overflow-y-auto border border-gray-200 rounded-md">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 sticky top-0">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium text-gray-600">Member</th>
              <th scope="col" className="px-3 py-2 text-left font-medium text-gray-600">Registration</th>
              <th scope="col" className="px-3 py-2 text-left font-medium text-gray-600">Approved voter</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shown.map((v) => (
              <tr key={v.id}>
                <td className="px-3 py-2"><span className="font-medium text-gray-900">{v.name}</span><br /><span className="text-gray-500">{v.email}</span></td>
                <td className="px-3 py-2 text-gray-700">{v.registrationCompletedAt ? 'Complete' : 'Pending'}</td>
                <td className="px-3 py-2">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={v.approvedVoter}
                      disabled={busy}
                      onChange={(e) => update({ userIds: [v.id], approved: e.target.checked }, () => `${e.target.checked ? 'Approved' : 'Removed'} ${v.name}.`)}
                      className="h-4 w-4"
                    />
                    <span className="sr-only">Approved voter: {v.name}</span>
                    <span aria-hidden="true">{v.approvedVoter ? 'Yes' : 'No'}</span>
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Field({ id, label, children, wide = false }: { id: string; label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      {children}
    </div>
  );
}
