import type { ElectionsResponse } from '@/components/elections/types';

/** One item in the home page "What's new" strip. */
export type WhatsNewItem = {
  id: string;
  icon: string;
  heading: string;
  body: string;
  link: { href: string; label: string };
  /** Extra link, e.g. for Election Commissioners. */
  secondaryLink?: { href: string; label: string };
};

/**
 * Turns the Elections API response into a "What's new" item for the home page,
 * or null when there is nothing to show (switch off, no election, or completed).
 */
/** Ends a sentence with one period, even when the date text already ends with "p.m.". */
function sentence(text: string): string {
  return text.endsWith('.') ? text : `${text}.`;
}

export function electionWhatsNew(data: ElectionsResponse | null | undefined): WhatsNewItem | null {
  if (!data?.enabled || !data.election || data.election.completed) return null;

  const { election, viewer, nomination } = data;
  const title = election.title || 'ABCC Board Election';
  const secondaryLink = viewer?.isCommissioner
    ? { href: '/elections/review', label: 'Review nominations' }
    : undefined;
  const base = { id: `election-${election.id}`, icon: '🗳️', heading: title, secondaryLink };

  if (election.window === 'not_open') {
    return {
      ...base,
      body: sentence(`Nominations open ${election.opensAtText}`),
      link: { href: '/elections', label: 'Election details' },
    };
  }

  if (election.window === 'open') {
    if (nomination) {
      return {
        ...base,
        body: 'Your nomination has been received. The Election Commissioners will confirm eligibility.',
        link: { href: '/elections', label: 'View your nomination' },
      };
    }
    return {
      ...base,
      body: sentence(`Nominations are open until ${election.closesAtText}`),
      link: viewer?.isVoter
        ? { href: '/elections', label: 'Nominate yourself' }
        : { href: '/elections', label: 'Election details' },
    };
  }

  // Nominations closed
  if (election.candidatesPublished) {
    return {
      ...base,
      body: 'The candidates for the Board election have been announced.',
      link: { href: '/elections/candidates', label: 'Meet the candidates' },
    };
  }
  return {
    ...base,
    body: 'Nominations have closed. Candidates will be announced soon.',
    link: { href: '/elections', label: 'Election details' },
  };
}
