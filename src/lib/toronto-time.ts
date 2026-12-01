/**
 * Toronto (America/Toronto) time helpers. Election times are stored as UTC ISO
 * strings and shown and edited in Toronto time, with daylight saving handled
 * by the built-in Intl time-zone data (no libraries).
 */

export const TORONTO_TIME_ZONE = 'America/Toronto';

type Parts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

function torontoParts(date: Date): Parts & { zone: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TORONTO_TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'short',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
    second: Number(get('second')),
    zone: get('timeZoneName'),
  };
}

/** Minutes Toronto is offset from UTC at that instant (e.g. -300 in winter). */
function torontoOffsetMinutes(date: Date): number {
  const p = torontoParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60_000);
}

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Converts a Toronto wall-clock time ("2026-12-06T23:59" or with seconds, as
 * from <input type="datetime-local">) to a UTC ISO string. Returns null when
 * the value isn't a valid date and time.
 */
export function torontoLocalToUtcIso(local: string): string | null {
  const m = LOCAL_PATTERN.exec(local.trim());
  if (!m) return null;
  const [year, month, day, hour, minute, second] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? '0'].map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  if (new Date(wallAsUtc).getUTCDate() !== day) return null; // e.g. 31 November
  // Guess with the offset at the wall time, then correct once for a DST change in between
  let utc = wallAsUtc - torontoOffsetMinutes(new Date(wallAsUtc)) * 60_000;
  utc = wallAsUtc - torontoOffsetMinutes(new Date(utc)) * 60_000;
  return new Date(utc).toISOString();
}

const pad = (n: number) => String(n).padStart(2, '0');

/** UTC ISO → "2026-12-06T23:59" (Toronto), for datetime-local inputs. */
export function utcIsoToTorontoLocal(iso: string): string {
  const p = torontoParts(new Date(iso));
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** UTC ISO → "2026-12-03 21:14:05 EST", for records and exports. */
export function formatTorontoTimestamp(iso: string): string {
  const p = torontoParts(new Date(iso));
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)} ${p.zone}`;
}

/** UTC ISO → "11:59 pm on Sunday, December 6, 2026", for people to read. */
export function formatTorontoReadable(iso: string): string {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: TORONTO_TIME_ZONE,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
  const time = new Intl.DateTimeFormat('en-CA', {
    timeZone: TORONTO_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(date)
    .replace(/\s?a\.?m\.?/i, ' am')
    .replace(/\s?p\.?m\.?/i, ' pm');
  return `${time} on ${day}`;
}
