/**
 * Feature switches admins can turn on/off from Dashboard → Features.
 *
 * Only released features belong here. Add an entry, then gate the UI with
 * useFeature() and enforce it in the API with requireFeature(). The default
 * applies until an admin changes the switch for the first time.
 */

export const FEATURE_PAGES = ['Home', 'Events', 'Profile', 'Membership', 'Gallery', 'Donations', 'Members', 'Elections'] as const;
export type FeaturePage = (typeof FEATURE_PAGES)[number];

type FeatureDefinition = {
  label: string;
  page: FeaturePage;
  description: string;
  defaultEnabled: boolean;
};

export const FEATURES = {
  eventRegistration: {
    label: 'Event registration',
    page: 'Events',
    description:
      'Members can register for events whose status is "Registration Started". When off, Register buttons are hidden and registrations are refused.',
    defaultEnabled: false,
  },
  family: {
    label: 'Family members',
    page: 'Profile',
    description:
      'Family section on the profile page, family invite links, and adding family members to event registrations.',
    defaultEnabled: false,
  },
  memberRegistration: {
    label: 'New member registration',
    page: 'Membership',
    description:
      'New members can register using an invite link. When off, invite links show a "registration paused" message. Existing members can still update their details.',
    defaultEnabled: true,
  },
  donations: {
    label: 'Donations',
    page: 'Donations',
    description: 'Donate buttons, the donations page and the donation form.',
    defaultEnabled: true,
  },
  galleryUpload: {
    label: 'Photo uploads to Google Drive',
    page: 'Gallery',
    description: 'Shows signed-in members the "Upload photos to Drive" link on event galleries.',
    defaultEnabled: true,
  },
  addressLookup: {
    label: 'Address search',
    page: 'Membership',
    description:
      'Registration and profile forms suggest real Canadian street addresses as members type (Government of Canada Geolocator; fills street, city and province). When off, addresses are typed by hand.',
    defaultEnabled: true,
  },
  emailSignIn: {
    label: 'Email sign-in link',
    page: 'Membership',
    description:
      'Adds "Email me a sign-in link" to the login page, for people who don’t want to use Google. The link is sent from the Sign-in links address in Settings → Email and works once, for 15 minutes.',
    defaultEnabled: false,
  },
  memberDeletion: {
    label: 'Delete deactivated members',
    page: 'Members',
    description:
      'Admins can permanently delete a member from Dashboard → Members → Inactive Members. The member must be deactivated first; deletion cannot be undone.',
    defaultEnabled: false,
  },
  elections: {
    label: 'Board election nominations',
    page: 'Elections',
    description:
      'The Elections page where approved voters nominate themselves, the Commissioners’ review page, and the Candidates page once published. Nominations are accepted only between the election’s opening and closing times.',
    defaultEnabled: false,
  },
} as const satisfies Record<string, FeatureDefinition>;

export type FeatureKey = keyof typeof FEATURES;
export type FeatureFlags = Record<FeatureKey, boolean>;

export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];

export function isFeatureKey(value: unknown): value is FeatureKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FEATURES, value);
}

/** Applies stored switch values over the defaults; unknown stored keys are ignored. */
export function resolveFeatureFlags(stored: Array<{ key: string; enabled: boolean }>): FeatureFlags {
  const flags = Object.fromEntries(FEATURE_KEYS.map((key) => [key, FEATURES[key].defaultEnabled])) as FeatureFlags;
  for (const row of stored) {
    if (isFeatureKey(row.key)) flags[row.key] = Boolean(row.enabled);
  }
  return flags;
}
