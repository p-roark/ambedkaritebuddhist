'use client';

export type DashboardTabItem<T extends string> = {
  id: T;
  label: string;
  /** Short extra text, e.g. "12" or "5 active · 2 pending" */
  detail?: string;
  /** Count that needs attention (shown in red), e.g. pending messages */
  badge?: number;
};

export type DashboardGroup<T extends string> = { label: string; tabs: T[] };

type Props<T extends string> = {
  tabs: Array<DashboardTabItem<T>>;
  groups: Array<DashboardGroup<T>>;
  active: T;
  onSelect: (id: T) => void;
};

/**
 * Dashboard sections, grouped. A sidebar on large screens (every section and
 * badge always visible); a section picker on phones and tablets.
 */
export function DashboardNav<T extends string>({ tabs, groups, active, onSelect }: Props<T>) {
  const byId = new Map(tabs.map((t) => [t.id, t]));
  // Groups keep their tabs in order; any tab not listed in a group goes in "Other"
  const listed = new Set(groups.flatMap((g) => g.tabs));
  const resolved = [
    ...groups.map((g) => ({ label: g.label, items: g.tabs.map((id) => byId.get(id)).filter((t): t is DashboardTabItem<T> => Boolean(t)) })),
    { label: 'Other', items: tabs.filter((t) => !listed.has(t.id)) },
  ].filter((g) => g.items.length > 0);

  const optionText = (t: DashboardTabItem<T>) =>
    `${t.label}${t.badge ? ` (${t.badge} pending)` : t.detail ? ` (${t.detail})` : ''}`;

  return (
    <>
      {/* Phones and tablets: a picker */}
      <div className="lg:hidden">
        <label htmlFor="dashboard-section" className="block text-sm font-medium text-gray-700 mb-1">
          Section
        </label>
        <select
          id="dashboard-section"
          value={active}
          onChange={(e) => onSelect(e.target.value as T)}
          className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-base bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {resolved.map((g) =>
            g.items.length === 1 && g.items[0].label === g.label ? (
              <option key={g.label} value={g.items[0].id}>
                {optionText(g.items[0])}
              </option>
            ) : (
              <optgroup key={g.label} label={g.label}>
                {g.items.map((t) => (
                  <option key={t.id} value={t.id}>
                    {optionText(t)}
                  </option>
                ))}
              </optgroup>
            ),
          )}
        </select>
      </div>

      {/* Large screens: a sidebar */}
      <nav aria-label="Dashboard sections" className="hidden lg:block w-56 shrink-0 lg:sticky lg:top-24">
        <div className="space-y-5">
          {resolved.map((g) => {
            const single = g.items.length === 1 && g.items[0].label === g.label;
            return (
              <div key={g.label}>
                {!single && <p className="px-3 mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">{g.label}</p>}
                <ul className="space-y-0.5">
                  {g.items.map((t) => {
                    const isActive = t.id === active;
                    return (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => onSelect(t.id)}
                          aria-current={isActive ? 'page' : undefined}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-left text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                            isActive
                              ? 'bg-blue-50 text-blue-700 font-semibold'
                              : t.badge
                                ? 'text-red-700 font-semibold hover:bg-gray-100'
                                : 'text-gray-700 font-medium hover:bg-gray-100'
                          } ${single ? 'font-semibold' : ''}`}
                        >
                          <span className="truncate">{t.label}</span>
                          {t.badge ? (
                            <span className="inline-flex min-w-[1.25rem] h-5 px-1.5 items-center justify-center rounded-full bg-red-600 text-white text-xs font-bold">
                              {t.badge}
                              <span className="sr-only"> pending</span>
                            </span>
                          ) : t.detail ? (
                            <span className={`text-xs ${isActive ? 'text-blue-600' : 'text-gray-500'} whitespace-nowrap`}>{t.detail}</span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </nav>
    </>
  );
}
