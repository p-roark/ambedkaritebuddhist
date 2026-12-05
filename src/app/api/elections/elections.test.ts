// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb, type TestSqlite } from '@/test/sqlite-db';
import { DECLARATIONS, NOT_A_VOTER_MESSAGE } from '@/lib/elections';

// Real migrations on in-memory SQLite (see src/test/sqlite-db.ts)
const state = vi.hoisted(() => ({
  sqlite: null as unknown as TestSqlite,
  db: null as unknown,
  sessionEmail: null as string | null,
  sessionRole: 'MEMBER',
}));

vi.mock('@/db', () => ({ getDb: () => state.db }));
vi.mock('@/lib/auth', () => ({
  auth: async () =>
    state.sessionEmail ? { user: { email: state.sessionEmail, name: 'Test User', image: null, role: state.sessionRole } } : null,
}));
// In-memory stand-in for the R2 bucket
const bucket = vi.hoisted(() => {
  const objects = new Map<string, { data: Uint8Array; contentType?: string }>();
  return {
    objects,
    put: vi.fn(async (key: string, data: Uint8Array | ArrayBuffer, opts?: { httpMetadata?: { contentType?: string } }) => {
      objects.set(key, { data: data instanceof Uint8Array ? data : new Uint8Array(data), contentType: opts?.httpMetadata?.contentType });
    }),
    get: vi.fn(async (key: string) => {
      const o = objects.get(key);
      if (!o) return null;
      return {
        body: new Blob([o.data as BlobPart]).stream(),
        httpMetadata: { contentType: o.contentType },
        arrayBuffer: async () => o.data.slice().buffer,
      };
    }),
    delete: vi.fn(async (key: string) => void objects.delete(key)),
  };
});
vi.mock('@/lib/r2', () => ({ getEventImagesBucket: () => bucket }));
// Capture emails instead of calling Gmail
const sendEmailMock = vi.hoisted(() => vi.fn<[string, { to: string | string[]; subject: string; html: string }], Promise<boolean>>(async () => true));
vi.mock('@/lib/email', () => ({ sendEmail: sendEmailMock }));
const backgroundTasks = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock('@/lib/background', () => ({
  runInBackground: (_label: string, task: Promise<unknown>) => void backgroundTasks.push(task),
}));
const settleBackground = async () => {
  while (backgroundTasks.length) await Promise.allSettled(backgroundTasks.splice(0));
};

const { GET: getElection } = await import('./route');
const { POST: submitNomination } = await import('./nominations/route');
const { GET: getPhoto } = await import('./nominations/[id]/photo/route');
const { GET: getCandidates } = await import('./candidates/route');
const { GET: getReview } = await import('./review/route');
const { PATCH: updateNomination } = await import('./review/nominations/[id]/route');
const { GET: getLog } = await import('./review/nominations/[id]/log/route');
const { PUT: editDetails } = await import('./review/nominations/[id]/details/route');
const { GET: exportCsv } = await import('./review/export/route');
const { GET: exportPhotos } = await import('./review/photos/route');
const { POST: publish } = await import('./review/publish/route');
const { POST: completeElection } = await import('./review/complete/route');
const { GET: listElections, POST: createElection } = await import('../admin/elections/route');
const { PUT: updateElection } = await import('../admin/elections/[id]/route');
const { GET: listVoters, PATCH: updateVoters } = await import('../admin/voters/route');
const { POST: addCommissioner } = await import('../admin/election-commissioners/route');
const { GET: publicImage } = await import('../events/image/route');
const { clearFeatureFlagsCache } = await import('@/lib/feature-flags-server');

const json = async <T = Record<string, unknown>>(res: Response) => (await res.json()) as T;
const jsonReq = (url: string, body?: unknown, method = 'POST') =>
  new NextRequest(`http://localhost${url}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const getReq = (url: string) => new NextRequest(`http://localhost${url}`);
const idParams = (id: string) => ({ params: Promise.resolve({ id }) });

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

function seedMember(id: string, email: string, opts: { voter?: boolean; registered?: boolean; status?: string; role?: string; invited?: boolean } = {}) {
  state.sqlite
    .prepare(
      'INSERT INTO "User" (id, name, email, passwordHash, role, status, referredBy, registrationCompletedAt, approvedVoter, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .run(
      id,
      `Member ${id}`,
      email,
      '',
      opts.role ?? 'MEMBER',
      opts.status ?? 'active',
      opts.invited === false ? null : 'BHIM-ABC-1234',
      opts.registered === false ? null : '2026-10-01T00:00:00.000Z',
      opts.voter === false ? 0 : 1,
      '2026-10-01',
      '2026-10-01',
    );
}

function seedElection({ opensAt, closesAt }: { opensAt: string; closesAt: string }) {
  state.sqlite
    .prepare(
      'INSERT INTO "Election" (id, title, intro, thankYouMessage, opensAt, closesAt, status, createdBy, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .run('el1', 'ABCC Board Election: Nominations', 'intro', 'Thank you. The Election Commissioners will confirm your eligibility by December 9.', opensAt, closesAt, 'active', 'admin@example.com', '2026-11-30', '2026-11-30');
  state.sqlite
    .prepare('INSERT INTO "ElectionPost" (id, electionId, title, seats, displayOrder, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run('post1', 'el1', 'Director', 5, 0, '2026-11-30', '2026-11-30');
}

const hourMs = 3_600_000;
const openWindow = () => ({ opensAt: new Date(Date.now() - hourMs).toISOString(), closesAt: new Date(Date.now() + hourMs).toISOString() });

function nominationForm(overrides: Record<string, unknown> = {}, photo: Uint8Array | null = JPEG, photoType = 'image/jpeg') {
  const fields: Record<string, unknown> = {
    electionId: 'el1',
    postId: 'post1',
    ballotName: 'Savitri Phule',
    phone: '(416) 555-0123',
    city: 'Brampton',
    about: 'I have volunteered with the community for ten years.',
    goals: 'Youth programs and newcomer support.',
    declarations: DECLARATIONS.map((d) => d.id),
    ...overrides,
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) value.forEach((v) => form.append(key, String(v)));
    else if (value !== undefined) form.append(key, String(value));
  }
  if (photo) form.append('photo', new File([photo as BlobPart], 'me.jpg', { type: photoType }));
  return new NextRequest('http://localhost/api/elections/nominations', { method: 'POST', body: form, headers: { 'cf-connecting-ip': '203.0.113.9', 'user-agent': 'TestBrowser/1.0' } });
}

const as = (email: string | null, role = 'MEMBER') => {
  state.sessionEmail = email;
  state.sessionRole = role;
};

beforeEach(() => {
  const { sqlite, db } = createTestDb();
  state.sqlite = sqlite;
  state.db = db;
  sqlite.prepare('INSERT INTO "FeatureFlag" (key, enabled, updatedAt) VALUES (?, 1, ?)').run('elections', '2026-11-30');
  clearFeatureFlagsCache();
  bucket.objects.clear();
  sendEmailMock.mockClear();
  seedMember('voter', 'voter@example.org');
  seedMember('voter2', 'voter2@example.org');
  seedMember('nonvoter', 'nonvoter@example.org', { voter: false });
  seedMember('comm', 'comm@example.org');
  state.sqlite.prepare('INSERT INTO "ElectionCommissioner" (userId, addedBy, addedAt) VALUES (?, ?, ?)').run('comm', 'admin@example.com', '2026-11-30');
  as('voter@example.org');
});

describe('access', () => {
  it('signed-out visitors get 401 (the page sends them to sign in)', async () => {
    seedElection(openWindow());
    as(null);
    expect((await getElection()).status).toBe(401);
    expect((await submitNomination(nominationForm())).status).toBe(401);
  });

  it('everything is hidden while the feature switch is off', async () => {
    seedElection(openWindow());
    state.sqlite.prepare('UPDATE "FeatureFlag" SET enabled = 0').run();
    clearFeatureFlagsCache();
    expect(await json(await getElection())).toMatchObject({ enabled: false });
    expect((await submitNomination(nominationForm())).status).toBe(403);
  });

  it('a member who is not on the voters’ list sees the message and cannot submit', async () => {
    seedElection(openWindow());
    as('nonvoter@example.org');
    const view = await json<{ viewer: { isVoter: boolean } }>(await getElection());
    expect(view.viewer.isVoter).toBe(false);
    const res = await submitNomination(nominationForm());
    expect(res.status).toBe(403);
    expect((await json(res)).error).toBe(NOT_A_VOTER_MESSAGE);
    expect(bucket.objects.size).toBe(0);
  });

  it('members who have not finished registering, or are inactive, cannot submit', async () => {
    seedElection(openWindow());
    seedMember('unreg', 'unreg@example.org', { registered: false });
    seedMember('gone', 'gone@example.org', { status: 'inactive' });
    as('unreg@example.org');
    expect((await submitNomination(nominationForm())).status).toBe(403);
    as('gone@example.org');
    expect((await submitNomination(nominationForm())).status).toBe(403);
  });
});

describe('submitting', () => {
  it('saves a valid nomination with the photo stored privately, logs it, and emails both copies', async () => {
    seedElection(openWindow());
    const res = await submitNomination(nominationForm());
    expect(res.status).toBe(201);
    const { id, submittedAtToronto, thankYouMessage } = await json<{ id: string; submittedAtToronto: string; thankYouMessage: string }>(res);
    expect(thankYouMessage).toBe('Thank you. The Election Commissioners will confirm your eligibility by December 9.');
    expect(submittedAtToronto).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} E[SD]T$/);

    const row = state.sqlite.prepare('SELECT * FROM "Nomination" WHERE id = ?').get(id) as Record<string, string>;
    expect(row).toMatchObject({
      fullName: 'Member voter',
      email: 'voter@example.org',
      ballotName: 'Savitri Phule',
      phone: '416-555-0123',
      status: 'submitted',
      photoKey: `nominations/el1/${id}.jpg`,
    });
    expect(bucket.objects.get(`nominations/el1/${id}.jpg`)?.contentType).toBe('image/jpeg');

    const log = state.sqlite.prepare('SELECT * FROM "ElectionLog" WHERE nominationId = ?').all(id) as Array<Record<string, string>>;
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ action: 'nomination_submitted', actorEmail: 'voter@example.org', ip: '203.0.113.9', userAgent: 'TestBrowser/1.0' });
    expect(JSON.parse(log[0].details).snapshot.declarations).toHaveLength(DECLARATIONS.length);

    await settleBackground();
    // No Elections address set: the Commissioners' copy goes to the organization email
    const orgEmail = (state.sqlite.prepare('SELECT email FROM "OrganizationSettings" WHERE id = ?').get('main') as { email?: string } | undefined)?.email ?? 'info@ambedkaritebuddhist.ca';
    const recipients = sendEmailMock.mock.calls.map(([purpose, m]) => [purpose, m.to]);
    expect(recipients).toEqual(expect.arrayContaining([['elections', 'voter@example.org'], ['elections', orgEmail]]));

    // The page then shows it read-only
    const view = await json<{ nomination: { ballotName: string; photoUrl: string } }>(await getElection());
    expect(view.nomination.ballotName).toBe('Savitri Phule');
  });

  it('sends the Commissioners’ copy to the Elections address once one is set', async () => {
    seedElection(openWindow());
    state.sqlite
      .prepare('INSERT INTO "EmailSender" (purpose, address, updatedBy, updatedAt) VALUES (?, ?, ?, ?)')
      .run('elections', 'elections@example.org', 'admin@example.com', '2026-11-30');
    expect((await submitNomination(nominationForm())).status).toBe(201);
    await settleBackground();
    expect(sendEmailMock.mock.calls.map(([, m]) => m.to)).toEqual(expect.arrayContaining(['voter@example.org', 'elections@example.org']));
  });

  it('accepts PNG photos', async () => {
    seedElection(openWindow());
    expect((await submitNomination(nominationForm({}, PNG, 'image/png'))).status).toBe(201);
  });

  it('refuses a second nomination from the same member (double click, resubmit)', async () => {
    seedElection(openWindow());
    const [a, b] = await Promise.all([submitNomination(nominationForm()), submitNomination(nominationForm())]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const again = await submitNomination(nominationForm({ ballotName: 'Someone Else' }));
    expect(again.status).toBe(409);
    expect((await json(again)).alreadySubmitted).toBe(true);
    expect(state.sqlite.prepare('SELECT COUNT(*) AS n FROM "Nomination"').get()).toEqual({ n: 1 });
    expect(bucket.objects.size).toBe(1); // the losing request's photo was removed
  });

  it('refuses photos over 5 MB, non-images and missing photos', async () => {
    seedElection(openWindow());
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(JPEG);
    const tooBig = await submitNomination(nominationForm({}, big));
    expect(tooBig.status).toBe(400);
    expect((await json<{ fieldErrors: { photo: string } }>(tooBig)).fieldErrors.photo).toMatch(/smaller than 5 MB/);

    const fake = await submitNomination(nominationForm({}, new TextEncoder().encode('<svg onload=alert(1)>'), 'image/jpeg'));
    expect((await json<{ fieldErrors: { photo: string } }>(fake)).fieldErrors.photo).toMatch(/JPG or PNG/);

    const none = await submitNomination(nominationForm({}, null));
    expect((await json<{ fieldErrors: { photo: string } }>(none)).fieldErrors.photo).toMatch(/Add a photo/);
    expect(bucket.objects.size).toBe(0);
  });

  it('checks required fields, word limits and declarations on the server', async () => {
    seedElection(openWindow());
    const res = await submitNomination(
      nominationForm({
        ballotName: 'x'.repeat(61),
        phone: '555-0123',
        city: '',
        about: Array.from({ length: 151 }, () => 'word').join(' '),
        goals: '',
        declarations: DECLARATIONS.slice(0, -1).map((d) => d.id),
      }),
    );
    expect(res.status).toBe(400);
    const { fieldErrors } = await json<{ fieldErrors: Record<string, string> }>(res);
    expect(Object.keys(fieldErrors).sort()).toEqual(['about', 'ballotName', 'city', 'declarations', 'goals', 'phone']);
    expect(fieldErrors.about).toMatch(/150 words or fewer \(it has 151\)/);
  });

  it('refuses nominations after the close time and before the opening time', async () => {
    seedElection({ opensAt: new Date(Date.now() - 2 * hourMs).toISOString(), closesAt: new Date(Date.now() - 1000).toISOString() });
    const late = await submitNomination(nominationForm());
    expect(late.status).toBe(403);
    expect((await json(late)).error).toMatch(/^Nominations closed at/);
    expect((await json<{ election: { window: string } }>(await getElection())).election.window).toBe('closed');

    state.sqlite.prepare('UPDATE "Election" SET opensAt = ?, closesAt = ?').run(new Date(Date.now() + hourMs).toISOString(), new Date(Date.now() + 2 * hourMs).toISOString());
    const early = await submitNomination(nominationForm());
    expect(early.status).toBe(403);
    expect((await json(early)).error).toMatch(/^Nominations open at/);
  });
});

describe('privacy of photos and details', () => {
  it('only the candidate and Commissioners can see a photo until candidates are published', async () => {
    seedElection(openWindow());
    const { id } = await json<{ id: string }>(await submitNomination(nominationForm()));

    expect((await getPhoto(getReq('/'), idParams(id))).status).toBe(200); // the candidate
    as('voter2@example.org');
    expect((await getPhoto(getReq('/'), idParams(id))).status).toBe(404);
    as('admin@example.com', 'ADMIN');
    expect((await getPhoto(getReq('/'), idParams(id))).status).toBe(401); // admins without a member record: no
    as('comm@example.org');
    expect((await getPhoto(getReq('/'), idParams(id))).status).toBe(200);

    // The public event-image route never serves nomination photos
    expect((await publicImage(getReq(`/api/events/image?key=${encodeURIComponent(`nominations/el1/${id}.jpg`)}`))).status).toBe(404);
  });

  it('non-Commissioners (including admins) cannot open the review page or exports', async () => {
    seedElection(openWindow());
    seedMember('adm', 'adm@example.org', { role: 'ADMIN' });
    for (const email of ['voter@example.org', 'adm@example.org']) {
      as(email, email.startsWith('adm') ? 'ADMIN' : 'MEMBER');
      expect((await getReview(getReq('/api/elections/review'))).status).toBe(403);
      expect((await exportCsv(getReq('/api/elections/review/export'))).status).toBe(403);
      expect((await exportPhotos(getReq('/api/elections/review/photos'))).status).toBe(403);
    }
  });
});

describe('Commissioners', () => {
  async function withTwoNominations() {
    seedElection(openWindow());
    const a = await json<{ id: string }>(await submitNomination(nominationForm()));
    as('voter2@example.org');
    const b = await json<{ id: string }>(await submitNomination(nominationForm({ ballotName: 'B. R. Candidate', phone: '647 555 0199' }, PNG, 'image/png')));
    as('comm@example.org');
    return { a: a.id, b: b.id };
  }

  it('see every nomination with phone numbers, change status and add private notes (logged)', async () => {
    const { a, b } = await withTwoNominations();
    const review = await json<{ nominations: Array<{ id: string; phone: string; status: string }> }>(await getReview(getReq('/api/elections/review')));
    expect(review.nominations.map((n) => n.phone)).toEqual(['416-555-0123', '647-555-0199']);

    expect((await updateNomination(jsonReq('/', { status: 'eligible', note: 'Membership confirmed' }, 'PATCH'), idParams(a))).status).toBe(200);
    expect((await updateNomination(jsonReq('/', { status: 'not_eligible' }, 'PATCH'), idParams(b))).status).toBe(200);
    expect((await updateNomination(jsonReq('/', { status: 'approved' }, 'PATCH'), idParams(b))).status).toBe(400);

    const { entries } = await json<{ entries: Array<{ action: string; actorEmail: string; details: Record<string, unknown> }> }>(await getLog(getReq('/'), idParams(a)));
    expect(entries.map((e) => e.action)).toEqual(['nomination_submitted', 'status_changed']);
    expect(entries[1]).toMatchObject({ actorEmail: 'comm@example.org', details: { from: 'submitted', to: 'eligible', noteAfter: 'Membership confirmed' } });
  });

  function editForm(overrides: Record<string, string> = {}, photo?: { bytes: Uint8Array; type: string }) {
    const fields: Record<string, string> = {
      postId: 'post1',
      ballotName: 'Savitri Phule',
      phone: '416-555-0123',
      city: 'Brampton',
      about: 'I have volunteered with the community for ten years.',
      goals: 'Youth programs and newcomer support.',
      reason: 'Candidate emailed a correction.',
      ...overrides,
    };
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    if (photo) form.append('photo', new File([photo.bytes as BlobPart], 'new.png', { type: photo.type }));
    return new NextRequest('http://localhost/', { method: 'PUT', body: form });
  }

  it('can correct a candidate’s details and photo, with a reason; the change is logged with before and after', async () => {
    const { a } = await withTwoNominations();
    const res = await editDetails(editForm({ ballotName: 'Savitribai Phule', city: 'Mississauga' }, { bytes: PNG, type: 'image/png' }), idParams(a));
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ ok: true, changed: true });

    const row = state.sqlite.prepare('SELECT ballotName, city, about, photoKey, photoContentType FROM "Nomination" WHERE id = ?').get(a) as Record<string, string>;
    expect(row).toMatchObject({ ballotName: 'Savitribai Phule', city: 'Mississauga', photoContentType: 'image/png' });
    expect(row.photoKey).toMatch(new RegExp(`^nominations/el1/${a}-\\d+\\.png$`));
    // The original photo is kept for the record
    expect(bucket.objects.has(`nominations/el1/${a}.jpg`)).toBe(true);
    expect(bucket.objects.has(row.photoKey)).toBe(true);

    const { entries } = await json<{ entries: Array<{ action: string; actorEmail: string; details: Record<string, unknown> }> }>(await getLog(getReq('/'), idParams(a)));
    const edit = entries.find((e) => e.action === 'details_edited');
    expect(edit).toMatchObject({
      actorEmail: 'comm@example.org',
      details: {
        reason: 'Candidate emailed a correction.',
        changes: { ballotName: { from: 'Savitri Phule', to: 'Savitribai Phule' }, city: { from: 'Brampton', to: 'Mississauga' } },
        photo: { fromKey: `nominations/el1/${a}.jpg` },
      },
    });

    // The review list points at the new photo, so browsers don't show a cached old one
    const review = await json<{ nominations: Array<{ id: string; photoUrl: string }> }>(await getReview(getReq('/api/elections/review')));
    expect(review.nominations.find((n) => n.id === a)?.photoUrl).toContain('?v=');
    const photo = await getPhoto(getReq('/'), idParams(a));
    expect(photo.headers.get('content-type')).toBe('image/png');
  });

  it('applies the nomination form’s rules and requires a reason', async () => {
    const { a } = await withTwoNominations();
    const res = await editDetails(editForm({ reason: '', ballotName: '', about: 'word '.repeat(151), postId: 'other-post' }), idParams(a));
    expect(res.status).toBe(400);
    const body = await json<{ fieldErrors: Record<string, string> }>(res);
    expect(Object.keys(body.fieldErrors).sort()).toEqual(['about', 'ballotName', 'reason']);

    const wrongPost = await editDetails(editForm({ postId: 'other-post' }), idParams(a));
    expect((await json<{ fieldErrors: Record<string, string> }>(wrongPost)).fieldErrors.postId).toBeDefined();

    const badPhoto = await editDetails(editForm({}, { bytes: new Uint8Array([1, 2, 3]), type: 'image/png' }), idParams(a));
    expect((await json<{ fieldErrors: Record<string, string> }>(badPhoto)).fieldErrors.photo).toBeDefined();

    expect(await json(await editDetails(editForm(), idParams(a)))).toEqual({ ok: true, changed: false });
  });

  it('only Commissioners can edit, and not after the election is complete', async () => {
    const { a } = await withTwoNominations();
    as('voter@example.org');
    expect((await editDetails(editForm({ city: 'Ajax' }), idParams(a))).status).toBe(403);
    as('admin@example.org', 'ADMIN');
    expect((await editDetails(editForm({ city: 'Ajax' }), idParams(a))).status).toBe(403);

    as('comm@example.org');
    state.sqlite.prepare('UPDATE "Election" SET status = ? WHERE id = ?').run('completed', 'el1');
    expect((await editDetails(editForm({ city: 'Ajax' }), idParams(a))).status).toBe(403);
    expect((state.sqlite.prepare('SELECT city FROM "Nomination" WHERE id = ?').get(a) as { city: string }).city).toBe('Brampton');
  });

  it('export a CSV and a ZIP of photos named to match', async () => {
    const { a, b } = await withTwoNominations();
    const csvRes = await exportCsv(getReq('/api/elections/review/export'));
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    const csv = await csvRes.text();
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('Name on ballot');
    expect(csv).toContain(`Savitri-Phule-${a.slice(0, 8)}.jpg`);
    expect(csv).toContain(`B-R-Candidate-${b.slice(0, 8)}.png`);
    expect(csv).toContain('416-555-0123');

    const zipRes = await exportPhotos(getReq('/api/elections/review/photos'));
    expect(zipRes.headers.get('content-type')).toBe('application/zip');
    const zip = new Uint8Array(await zipRes.arrayBuffer());
    const text = new TextDecoder().decode(zip);
    expect(text).toContain(`Savitri-Phule-${a.slice(0, 8)}.jpg`);
    expect(text).toContain(`B-R-Candidate-${b.slice(0, 8)}.png`);

    const actions = (state.sqlite.prepare('SELECT action FROM "ElectionLog" WHERE nominationId IS NULL').all() as Array<{ action: string }>).map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['exported_csv', 'exported_photos']));
  });

  it('publishing shows only Eligible candidates to members, without private details', async () => {
    const { a, b } = await withTwoNominations();
    expect((await publish(jsonReq('/', { electionId: 'el1', publish: true }))).status).toBe(400); // nobody eligible yet
    await updateNomination(jsonReq('/', { status: 'eligible', note: 'secret note' }, 'PATCH'), idParams(a));

    as('nonvoter@example.org');
    expect(await json(await getCandidates())).toMatchObject({ published: false, candidates: [] });
    expect((await getPhoto(getReq('/'), idParams(a))).status).toBe(404);

    as('comm@example.org');
    expect((await publish(jsonReq('/', { electionId: 'el1', publish: true }))).status).toBe(200);

    as('nonvoter@example.org');
    const { candidates } = await json<{ candidates: Array<Record<string, unknown>> }>(await getCandidates());
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({ ballotName: 'Savitri Phule', city: 'Brampton' });
    expect(Object.keys(candidates[0]).sort()).toEqual(['about', 'ballotName', 'city', 'goals', 'id', 'photoUrl', 'postTitle']);
    expect(JSON.stringify(candidates)).not.toContain('secret note');
    expect((await getPhoto(getReq('/'), idParams(a))).status).toBe(200);
    expect((await getPhoto(getReq('/'), idParams(b))).status).toBe(404); // not eligible stays private
  });

  it('the election log cannot be changed or deleted', async () => {
    await withTwoNominations();
    expect(() => state.sqlite.prepare('UPDATE "ElectionLog" SET action = ?').run('x')).toThrow(/append-only/);
    expect(() => state.sqlite.prepare('DELETE FROM "ElectionLog"').run()).toThrow(/append-only/);
  });
});

describe('admin setup', () => {
  beforeEach(() => {
    seedMember('adm', 'adm@example.org', { role: 'ADMIN' });
    as('adm@example.org', 'ADMIN');
  });

  it('creates an election in Toronto time, with the close time running to 23:59:59', async () => {
    const res = await createElection(
      jsonReq('/', {
        title: 'ABCC Board Election: Nominations',
        intro: 'intro',
        thankYouMessage: 'Thanks',
        opensAtLocal: '2026-12-01T00:00',
        closesAtLocal: '2026-12-06T23:59',
        status: 'active',
        post: { title: 'Director', seats: 5 },
      }),
    );
    expect(res.status).toBe(201);
    const { id } = await json<{ id: string }>(res);
    const row = state.sqlite.prepare('SELECT opensAt, closesAt FROM "Election" WHERE id = ?').get(id);
    expect(row).toEqual({ opensAt: '2026-12-01T05:00:00.000Z', closesAt: '2026-12-07T04:59:59.000Z' });

    // Commissioners extend the deadline to December 9
    const extended = await updateElection(
      jsonReq('/', { title: 'ABCC Board Election: Nominations', opensAtLocal: '2026-12-01T00:00', closesAtLocal: '2026-12-09T23:59', status: 'active' }, 'PUT'),
      idParams(id),
    );
    expect(extended.status).toBe(200);
    const { elections } = await json<{ elections: Array<{ closesAtLocal: string; posts: Array<{ title: string; seats: number }> }> }>(await listElections(getReq('/')));
    expect(elections[0].closesAtLocal).toBe('2026-12-09T23:59');
    expect(elections[0].posts).toEqual([expect.objectContaining({ title: 'Director', seats: 5 })]);
    const log = state.sqlite.prepare('SELECT details FROM "ElectionLog" WHERE action = ?').get('election_updated') as { details: string };
    expect(JSON.parse(log.details).closesAt).toEqual({ from: '2026-12-07T04:59:59.000Z', to: '2026-12-10T04:59:59.000Z' });

    expect((await createElection(jsonReq('/', { title: 'x', opensAtLocal: '2026-12-06T00:00', closesAtLocal: '2026-12-01T00:00' }))).status).toBe(400);
  });

  it('approves every registered member as a voter in one step, and can remove one', async () => {
    seedMember('unreg', 'unreg@example.org', { registered: false, voter: false });
    const res = await updateVoters(jsonReq('/', { approveAllRegistered: true }, 'PATCH'));
    expect(await json(res)).toMatchObject({ changed: 1 }); // the registered non-voter; not the unregistered member
    expect(state.sqlite.prepare('SELECT approvedVoter FROM "User" WHERE id = ?').get('unreg')).toEqual({ approvedVoter: 0 });

    expect(await json(await updateVoters(jsonReq('/', { userIds: ['voter'], approved: false }, 'PATCH')))).toMatchObject({ changed: 1 });
    expect(state.sqlite.prepare('SELECT approvedVoter, approvedVoterBy FROM "User" WHERE id = ?').get('voter')).toEqual({ approvedVoter: 0, approvedVoterBy: 'adm@example.org' });
  });

  it('only admins can make a member a Commissioner', async () => {
    expect((await addCommissioner(jsonReq('/', { userId: 'voter2' }))).status).toBe(201);
    as('voter@example.org');
    expect((await addCommissioner(jsonReq('/', { userId: 'voter' }))).status).toBe(403);
  });
});

describe('completing an election', () => {
  it('Commissioners complete it with an internal note; nominations stop; members never see the note', async () => {
    seedElection(openWindow());
    const { id } = await json<{ id: string }>(await submitNomination(nominationForm()));

    as('comm@example.org');
    await updateNomination(jsonReq('/', { status: 'eligible' }, 'PATCH'), idParams(id));
    await publish(jsonReq('/', { electionId: 'el1', publish: true }));
    expect((await completeElection(jsonReq('/', { electionId: 'el1', note: '' }))).status).toBe(400);
    const done = await completeElection(jsonReq('/', { electionId: 'el1', note: 'Results certified by ElectionBuddy on Dec 15.' }));
    expect(done.status).toBe(200);
    expect((await completeElection(jsonReq('/', { electionId: 'el1', note: 'again' }))).status).toBe(409);

    const review = await json<{ election: { status: string; completedBy: string; completionNote: string } }>(await getReview(getReq('/api/elections/review')));
    expect(review.election).toMatchObject({ status: 'completed', completedBy: 'comm@example.org', completionNote: 'Results certified by ElectionBuddy on Dec 15.' });
    const log = state.sqlite.prepare('SELECT details FROM "ElectionLog" WHERE action = ?').get('election_completed') as { details: string };
    expect(JSON.parse(log.details).note).toBe('Results certified by ElectionBuddy on Dec 15.');

    // Members: told it is complete, no note, candidates still visible
    as('voter2@example.org');
    const page = await getElection();
    const pageText = await page.text();
    expect(JSON.parse(pageText).election).toMatchObject({ completed: true, window: 'closed' });
    expect(pageText).not.toContain('ElectionBuddy');
    const late = await submitNomination(nominationForm());
    expect(late.status).toBe(403);
    expect((await json(late)).error).toMatch(/complete/);
    expect((await json<{ candidates: unknown[] }>(await getCandidates())).candidates).toHaveLength(1);
  });

  it('only Commissioners can complete; admins cannot complete it from the settings form', async () => {
    seedElection(openWindow());
    seedMember('adm', 'adm@example.org', { role: 'ADMIN' });
    as('adm@example.org', 'ADMIN');
    expect((await completeElection(jsonReq('/', { electionId: 'el1', note: 'done' }))).status).toBe(403);
    const viaSettings = await updateElection(
      jsonReq('/', { title: 'x', opensAtLocal: '2026-12-01T00:00', closesAtLocal: '2026-12-06T23:59', status: 'completed' }, 'PUT'),
      idParams('el1'),
    );
    expect(viaSettings.status).toBe(400);
  });

  it('admins can reopen a completed election (clears the completion) and start a new one', async () => {
    seedElection(openWindow());
    as('comm@example.org');
    await completeElection(jsonReq('/', { electionId: 'el1', note: 'Completed by mistake' }));
    seedMember('adm', 'adm@example.org', { role: 'ADMIN' });
    as('adm@example.org', 'ADMIN');

    const reopened = await updateElection(
      jsonReq('/', { title: 'ABCC Board Election: Nominations', opensAtLocal: '2026-11-01T00:00', closesAtLocal: '2027-12-06T23:59', status: 'active' }, 'PUT'),
      idParams('el1'),
    );
    expect(reopened.status).toBe(200);
    expect(state.sqlite.prepare('SELECT status, completedAt, completionNote FROM "Election" WHERE id = ?').get('el1')).toEqual({ status: 'active', completedAt: null, completionNote: null });

    // Complete again, then start next year's election (draft until made active)
    as('comm@example.org');
    await completeElection(jsonReq('/', { electionId: 'el1', note: 'Done' }));
    as('adm@example.org', 'ADMIN');
    expect((await createElection(jsonReq('/', { title: '2027 Board Election', opensAtLocal: '2027-11-01T00:00', closesAtLocal: '2027-11-07T23:59', status: 'completed' }))).status).toBe(400);
    const created = await createElection(jsonReq('/', { title: '2027 Board Election', opensAtLocal: '2027-11-01T00:00', closesAtLocal: '2027-11-07T23:59', status: 'draft', post: { title: 'Director', seats: 5 } }));
    expect(created.status).toBe(201);
    const { elections } = await json<{ elections: Array<{ title: string; status: string }> }>(await listElections(getReq('/')));
    expect(elections.map((e) => [e.title, e.status])).toEqual(expect.arrayContaining([['2027 Board Election', 'draft'], ['ABCC Board Election: Nominations', 'completed']]));

    // Members still see the completed election until the new one is active
    as('voter@example.org');
    expect((await json<{ election: { title: string } }>(await getElection())).election.title).toBe('ABCC Board Election: Nominations');
  });
});

describe('voters list membership', () => {
  beforeEach(() => {
    seedMember('adm', 'adm@example.org', { role: 'ADMIN', registered: false, voter: false });
    seedMember('noinvite', 'noinvite@example.org', { invited: false, registered: false, voter: false });
    as('adm@example.org', 'ADMIN');
  });

  it('lists the same people as Dashboard → Members (no accounts without an invite)', async () => {
    const { members } = await json<{ members: Array<{ email: string }> }>(await listVoters(getReq('/')));
    const emails = members.map((m) => m.email);
    expect(emails).toContain('adm@example.org');
    expect(emails).not.toContain('noinvite@example.org');
  });

  it('"Approve all registered" includes admins who skipped the form, but not accounts without an invite', async () => {
    await updateVoters(jsonReq('/', { approveAllRegistered: true }, 'PATCH'));
    const flag = (id: string) => (state.sqlite.prepare('SELECT approvedVoter FROM "User" WHERE id = ?').get(id) as { approvedVoter: number }).approvedVoter;
    expect(flag('adm')).toBe(1);
    expect(flag('noinvite')).toBe(0);
    expect(await json(await updateVoters(jsonReq('/', { userIds: ['noinvite'], approved: true }, 'PATCH')))).toMatchObject({ changed: 0 });
  });

  it('accounts without an invite cannot be made Commissioners', async () => {
    expect((await addCommissioner(jsonReq('/', { userId: 'noinvite' }))).status).toBe(400);
  });
});
