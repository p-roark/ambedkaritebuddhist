import { torontoLocalToUtcIso } from '@/lib/toronto-time';

/** 'completed' is set only by the Commissioners (with a note), never from the admin settings form. */
export const ELECTION_STATUSES = ['draft', 'active', 'completed', 'archived'] as const;
export type ElectionStatus = (typeof ELECTION_STATUSES)[number];

export type ElectionSettingsInput = {
  title: string;
  intro: string;
  thankYouMessage: string;
  opensAt: string; // UTC ISO
  closesAt: string; // UTC ISO
  status: ElectionStatus;
};

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * Checks the admin's election settings. Times arrive as Toronto wall-clock
 * values ("2026-12-06T23:59"); a close time without seconds means the end of
 * that minute (23:59:59).
 */
export function validateElectionSettings(
  raw: Record<string, unknown>,
): { ok: true; value: ElectionSettingsInput } | { ok: false; error: string } {
  const title = str(raw.title);
  if (!title || title.length > 200) return { ok: false, error: 'Enter a title (up to 200 characters).' };
  const intro = str(raw.intro);
  if (intro.length > 2000) return { ok: false, error: 'Keep the introduction under 2000 characters.' };
  const thankYouMessage = str(raw.thankYouMessage);
  if (thankYouMessage.length > 500) return { ok: false, error: 'Keep the thank-you message under 500 characters.' };

  const opensLocal = str(raw.opensAtLocal);
  const closesLocalRaw = str(raw.closesAtLocal);
  const closesLocal = /T\d{2}:\d{2}$/.test(closesLocalRaw) ? `${closesLocalRaw}:59` : closesLocalRaw;
  const opensAt = torontoLocalToUtcIso(opensLocal);
  const closesAt = torontoLocalToUtcIso(closesLocal);
  if (!opensAt) return { ok: false, error: 'Enter when nominations open (Toronto time).' };
  if (!closesAt) return { ok: false, error: 'Enter when nominations close (Toronto time).' };
  if (Date.parse(closesAt) <= Date.parse(opensAt)) return { ok: false, error: 'Nominations must close after they open.' };

  const status = str(raw.status) || 'draft';
  if (!(ELECTION_STATUSES as readonly string[]).includes(status)) return { ok: false, error: 'Unknown election status.' };

  return { ok: true, value: { title, intro, thankYouMessage, opensAt, closesAt, status: status as ElectionStatus } };
}

export function validatePost(raw: Record<string, unknown>): { ok: true; value: { title: string; description: string; seats: number } } | { ok: false; error: string } {
  const title = str(raw.title);
  if (!title || title.length > 100) return { ok: false, error: 'Enter the position title (up to 100 characters).' };
  const description = str(raw.description);
  if (description.length > 500) return { ok: false, error: 'Keep the description under 500 characters.' };
  const seats = Number(raw.seats ?? 1);
  if (!Number.isInteger(seats) || seats < 1 || seats > 50) return { ok: false, error: 'Seats must be a whole number from 1 to 50.' };
  return { ok: true, value: { title, description, seats } };
}
