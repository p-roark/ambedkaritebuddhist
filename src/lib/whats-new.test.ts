import { describe, expect, it } from 'vitest';
import type { ElectionsResponse, ElectionView } from '@/components/elections/types';
import { electionWhatsNew } from './whats-new';

function makeData(election: Partial<ElectionView> | null, extra: Partial<ElectionsResponse> = {}): ElectionsResponse {
  return {
    enabled: true,
    election: election
      ? {
          id: 'e1',
          title: 'ABCC Board Election 2026',
          intro: '',
          thankYouMessage: '',
          opensAt: '',
          closesAt: '',
          opensAtText: 'Tue, Dec 1 at 12:00 am',
          closesAtText: 'Sun, Dec 6 at 11:59 pm',
          window: 'open',
          completed: false,
          candidatesPublished: false,
          commissionersEmail: '',
          ...election,
        }
      : null,
    viewer: { isCommissioner: false, isVoter: true },
    nomination: null,
    ...extra,
  };
}

describe('electionWhatsNew', () => {
  it('shows nothing when the switch is off, there is no election, or it is complete', () => {
    expect(electionWhatsNew(null)).toBeNull();
    expect(electionWhatsNew({ enabled: false, election: null })).toBeNull();
    expect(electionWhatsNew(makeData(null))).toBeNull();
    expect(electionWhatsNew(makeData({ completed: true, window: 'closed' }))).toBeNull();
  });

  it('invites approved voters to nominate while nominations are open', () => {
    const item = electionWhatsNew(makeData({}));
    expect(item?.heading).toBe('ABCC Board Election 2026');
    expect(item?.body).toContain('Sun, Dec 6 at 11:59 pm');
    expect(item?.link).toEqual({ href: '/elections', label: 'Nominate yourself' });
    expect(item?.secondaryLink).toBeUndefined();
  });

  it('does not double the period after "p.m."', () => {
    const item = electionWhatsNew(makeData({ closesAtText: 'Sunday, December 6, 2026 at 11:59 p.m.' }));
    expect(item?.body).toBe('Nominations are open until Sunday, December 6, 2026 at 11:59 p.m.');
  });

  it('links non-voters to the election details instead', () => {
    const item = electionWhatsNew(makeData({}, { viewer: { isCommissioner: false, isVoter: false } }));
    expect(item?.link.label).toBe('Election details');
  });

  it('tells members who already nominated where to see it', () => {
    const item = electionWhatsNew(
      makeData({}, { nomination: { id: 'n1' } as ElectionsResponse['nomination'] }),
    );
    expect(item?.link.label).toBe('View your nomination');
  });

  it('announces the opening date before nominations open', () => {
    const item = electionWhatsNew(makeData({ window: 'not_open' }));
    expect(item?.body).toBe('Nominations open Tue, Dec 1 at 12:00 am.');
  });

  it('links to the candidates once published, otherwise says they are coming', () => {
    expect(electionWhatsNew(makeData({ window: 'closed', candidatesPublished: true }))?.link).toEqual({
      href: '/elections/candidates',
      label: 'Meet the candidates',
    });
    expect(electionWhatsNew(makeData({ window: 'closed' }))?.body).toContain('announced soon');
  });

  it('gives Election Commissioners a link to review nominations', () => {
    const item = electionWhatsNew(makeData({}, { viewer: { isCommissioner: true, isVoter: true } }));
    expect(item?.secondaryLink).toEqual({ href: '/elections/review', label: 'Review nominations' });
  });
});
