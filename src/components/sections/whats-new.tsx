'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import type { ElectionsResponse } from '@/components/elections/types'
import { useFeature } from '@/lib/use-feature'
import { electionWhatsNew, type WhatsNewItem } from '@/lib/whats-new'

/**
 * "What's new" strip at the top of the home page, for signed-in members.
 * Shows timely items (currently the Board election) so members don't have
 * to find them in the menu. Renders nothing when there is nothing new.
 */
export function WhatsNew() {
  const { status } = useSession()
  const electionsEnabled = useFeature('elections') === true
  const active = status === 'authenticated' && electionsEnabled
  const [election, setElection] = useState<WhatsNewItem | null>(null)

  useEffect(() => {
    if (!active) return
    let alive = true
    fetch('/api/elections', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<ElectionsResponse>) : null))
      .then((data) => alive && setElection(electionWhatsNew(data)))
      .catch(() => alive && setElection(null))
    return () => {
      alive = false
    }
  }, [active])

  return <WhatsNewList items={active && election ? [election] : []} />
}

/** The strip itself; renders nothing for an empty list. */
export function WhatsNewList({ items }: { items: WhatsNewItem[] }) {
  if (items.length === 0) return null

  return (
    <section aria-labelledby="whats-new-heading" className="bg-primary-blue/5 border-b border-primary-blue/20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <h2 id="whats-new-heading" className="text-sm font-bold text-primary-blue uppercase tracking-widest mb-3">
          What&apos;s new
        </h2>
        <ul className="space-y-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="bg-white rounded-xl border-l-4 border-primary-saffron shadow-sm p-4 flex flex-col sm:flex-row sm:items-center gap-3"
            >
              <span aria-hidden="true" className="text-2xl">
                {item.icon}
              </span>
              <div className="flex-1">
                <h3 className="text-base font-bold text-text-dark">{item.heading}</h3>
                <p className="text-base text-text-medium">{item.body}</p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Link
                  href={item.link.href}
                  className="inline-block text-center px-5 py-2 rounded-full font-bold border-2 border-primary-blue bg-primary-blue text-white hover:bg-primary-blue/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-blue"
                >
                  {item.link.label}
                </Link>
                {item.secondaryLink && (
                  <Link
                    href={item.secondaryLink.href}
                    className="inline-block text-center px-5 py-2 rounded-full font-bold border-2 border-primary-blue text-primary-blue hover:bg-primary-blue hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-blue"
                  >
                    {item.secondaryLink.label}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
