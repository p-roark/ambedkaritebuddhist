/**
 * Board election nominations: form rules shared by the browser and the server.
 * Wording comes from the Election Commissioners (Sumit Karmarkar); change it
 * only with their approval, and bump DECLARATIONS_VERSION when declarations change.
 */

import { checkCanadianPhone, isValidCity } from '@/lib/registration';

export const DECLARATIONS_VERSION = 'declarations-2026-12-01c';

export const DECLARATIONS = [
  { id: 'age_member', text: 'I am 18 or older and a registered ABCC member.' },
  { id: 'not_bankrupt_no_paid_work', text: 'I am not bankrupt and I will not take paid work from ABCC while serving on the board.' },
  { id: 'will_serve', text: 'I will serve a two-year volunteer term and attend regular Board meetings.' },
  {
    id: 'will_sign_consents',
    text: 'If elected, I will sign a director’s consent, the Code of Conduct and a conflict of interest declaration.',
  },
  { id: 'share_profile', text: 'My name, photo and profile may be shared with members.' },
] as const;

export type DeclarationId = (typeof DECLARATIONS)[number]['id'];

export const NOT_A_VOTER_MESSAGE =
  'Only members on the final voters’ list can nominate. Contact the Election Commissioners if you think this is a mistake.';

export const LIMITS = {
  ballotNameChars: 60,
  cityChars: 80,
  aboutWords: 150,
  goalsWords: 100,
  /** Generous character caps so word limits can't be dodged with giant "words" */
  aboutChars: 1500,
  goalsChars: 1000,
  photoBytes: 5 * 1024 * 1024,
} as const;

export const PHOTO_TYPES = ['image/jpeg', 'image/png'] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];

export const NOMINATION_STATUSES = {
  submitted: 'Submitted',
  eligible: 'Eligible',
  not_eligible: 'Not eligible',
  withdrawn: 'Withdrawn',
} as const;
export type NominationStatus = keyof typeof NOMINATION_STATUSES;

export function isNominationStatus(value: unknown): value is NominationStatus {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(NOMINATION_STATUSES, value);
}

export function countWords(text: string): number {
  return (text.trim().match(/\S+/g) ?? []).length;
}

export type NominationFields = {
  postId: string;
  ballotName: string;
  phone: string;
  city: string;
  about: string;
  goals: string;
  declarations: DeclarationId[];
};

export type NominationFieldName = Exclude<keyof NominationFields, 'declarations'> | 'declarations' | 'photo';
export type NominationErrors = Partial<Record<NominationFieldName, string>>;

const text = (value: unknown) => (typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '');

/**
 * Checks the text fields and declarations. The photo is checked separately
 * (checkPhotoFile in the browser, checkPhotoBytes on the server).
 */
export function validateNomination(
  raw: Record<string, unknown>,
): { ok: true; value: NominationFields } | { ok: false; errors: NominationErrors } {
  const errors: NominationErrors = {};

  const postId = text(raw.postId);
  if (!postId) errors.postId = 'Choose the position you are nominating yourself for.';

  const ballotName = text(raw.ballotName).replace(/\s+/g, ' ');
  if (!ballotName) errors.ballotName = 'Enter your name as it should appear on the ballot.';
  else if (ballotName.length > LIMITS.ballotNameChars)
    errors.ballotName = `Keep your ballot name to ${LIMITS.ballotNameChars} characters or fewer.`;
  else if (!/\p{L}/u.test(ballotName)) errors.ballotName = 'Your ballot name should contain letters.';

  let phone = '';
  const phoneCheck = checkCanadianPhone(raw.phone);
  if (!text(raw.phone)) errors.phone = 'Enter a phone number the Commissioners can reach you on.';
  else if (!phoneCheck.ok) errors.phone = phoneCheck.error;
  else phone = phoneCheck.phone;

  const city = text(raw.city).replace(/\s+/g, ' ');
  if (!city) errors.city = 'Enter your city or area.';
  else if (city.length > LIMITS.cityChars || !isValidCity(city)) errors.city = 'Enter a real city or area, such as “Brampton”.';

  const about = text(raw.about);
  const aboutWords = countWords(about);
  if (!about) errors.about = 'Tell members about yourself.';
  else if (aboutWords > LIMITS.aboutWords)
    errors.about = `Please shorten this to ${LIMITS.aboutWords} words or fewer (it has ${aboutWords}).`;
  else if (about.length > LIMITS.aboutChars) errors.about = 'This is too long. Please shorten it.';

  const goals = text(raw.goals);
  const goalsWords = countWords(goals);
  if (!goals) errors.goals = 'Tell members what you would like to work on for ABCC.';
  else if (goalsWords > LIMITS.goalsWords)
    errors.goals = `Please shorten this to ${LIMITS.goalsWords} words or fewer (it has ${goalsWords}).`;
  else if (goals.length > LIMITS.goalsChars) errors.goals = 'This is too long. Please shorten it.';

  const given = Array.isArray(raw.declarations) ? raw.declarations.map(String) : [];
  const declarations = DECLARATIONS.map((d) => d.id).filter((id) => given.includes(id));
  if (declarations.length !== DECLARATIONS.length) errors.declarations = 'Please tick every declaration to submit your nomination.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { postId, ballotName, phone, city, about, goals, declarations } };
}

/** Fields Election Commissioners may correct. Name and email come from the member's account. */
export const COMMISSIONER_EDITABLE_FIELDS = ['postId', 'ballotName', 'phone', 'city', 'about', 'goals'] as const;
export type CommissionerEditableField = (typeof COMMISSIONER_EDITABLE_FIELDS)[number];
/** Longest reason a Commissioner can give for editing a candidate's details. */
export const MAX_EDIT_REASON = 500;

/** Browser-side photo check, before upload. Returns an error message or null. */
export function checkPhotoFile(file: { type: string; size: number } | null | undefined): string | null {
  if (!file || file.size === 0) return 'Add a photo of yourself with a clear view of your face.';
  if (!(PHOTO_TYPES as readonly string[]).includes(file.type)) return 'The photo must be a JPG or PNG file.';
  if (file.size > LIMITS.photoBytes) return 'The photo must be smaller than 5 MB. Try a smaller copy of it.';
  return null;
}

/** Server-side photo check on the actual bytes (the file name and declared type can lie). */
export function checkPhotoBytes(bytes: Uint8Array): { ok: true; type: PhotoType; extension: 'jpg' | 'png' } | { ok: false; error: string } {
  if (bytes.length === 0) return { ok: false, error: 'Add a photo of yourself with a clear view of your face.' };
  if (bytes.length > LIMITS.photoBytes) return { ok: false, error: 'The photo must be smaller than 5 MB. Try a smaller copy of it.' };
  const isJpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    bytes.length > 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (isJpeg) return { ok: true, type: 'image/jpeg', extension: 'jpg' };
  if (isPng) return { ok: true, type: 'image/png', extension: 'png' };
  return { ok: false, error: 'The photo must be a JPG or PNG file.' };
}

export type ElectionWindow = 'not_open' | 'open' | 'closed';

/** Whether nominations are open at `now`; the close time itself still counts as open. */
export function getElectionWindow(election: { opensAt: string; closesAt: string }, now: Date = new Date()): ElectionWindow {
  const t = now.getTime();
  if (t < Date.parse(election.opensAt)) return 'not_open';
  if (t > Date.parse(election.closesAt)) return 'closed';
  return 'open';
}

/** Default wording for a new election (Sumit's text for the 2026 Board election). */
export const DEFAULT_ELECTION = {
  title: 'ABCC Board Election 2026',
  intro:
    'Nominate yourself for one of 5 director seats, each for a 2-year term. Nominations close at 11:59 pm on Sunday, December 6. Know someone who would do a great job? Encourage them to nominate themselves.',
  thankYouMessage: 'Thank you. The Election Commissioners will confirm your eligibility by December 9.',
  opensAtLocal: '2026-12-01T00:00',
  closesAtLocal: '2026-12-06T23:59',
  post: { title: 'Board member', seats: 5, description: '2-year term' },
} as const;

/** Photo file name for exports: "Jane-Doe-1a2b3c4d.jpg". */
export function photoExportName(ballotName: string, nominationId: string, contentType: string): string {
  const slug =
    ballotName
      .normalize('NFKD')
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'candidate';
  return `${slug}-${nominationId.slice(0, 8)}.${contentType === 'image/png' ? 'png' : 'jpg'}`;
}
