'use client'

import Link from 'next/link'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

export type NavItem = { href: string; label: string }

type Props = {
  items: NavItem[]
  isActive: (href: string) => boolean
  linkClass: (href: string) => string
  pathname: string | null
}

const GAP_PX = 4 // matches space-x-1 between links

// useLayoutEffect warns during server rendering; the measuring only matters in the browser
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * Desktop menu that shows as many links as fit in the available width and
 * moves the rest into a "More" dropdown. Widths are measured from an
 * invisible copy of every link, and re-measured when the space changes.
 */
export function PriorityNav({ items, isActive, linkClass, pathname }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  const moreMeasureRef = useRef<HTMLSpanElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const [visibleCount, setVisibleCount] = useState(items.length)
  // Open state remembers the page it was opened on, so navigating closes it
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn !== null && openOn === (pathname ?? '')
  const setOpen = useCallback(
    (next: boolean | ((was: boolean) => boolean)) =>
      setOpenOn((prev) => {
        const was = prev !== null && prev === (pathname ?? '')
        const value = typeof next === 'function' ? next(was) : next
        return value ? pathname ?? '' : null
      }),
    [pathname],
  )

  const itemsKey = items.map((i) => i.href).join('|')

  const recalculate = useCallback(() => {
    const container = containerRef.current
    const measure = measureRef.current
    if (!container || !measure) return
    const available = container.clientWidth
    const widths = Array.from(measure.children).map((el) => (el as HTMLElement).offsetWidth)
    const total = widths.reduce((sum, w) => sum + w, 0) + GAP_PX * Math.max(0, widths.length - 1)
    if (total <= available) {
      setVisibleCount(widths.length)
      return
    }
    const moreWidth = (moreMeasureRef.current?.offsetWidth ?? 90) + GAP_PX
    let used = 0
    let count = 0
    for (const w of widths) {
      const next = used + (count > 0 ? GAP_PX : 0) + w
      if (next + moreWidth > available) break
      used = next
      count++
    }
    setVisibleCount(count)
  }, [])

  useIsomorphicLayoutEffect(() => {
    recalculate()
  }, [recalculate, itemsKey])

  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => recalculate())
    observer.observe(container)
    // Web fonts can change link widths after they load
    void document.fonts?.ready.then(() => recalculate())
    return () => observer.disconnect()
  }, [recalculate])

  // Close the dropdown on outside clicks and Escape
  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, setOpen])

  const visible = items.slice(0, visibleCount)
  const overflow = items.slice(visibleCount)
  const overflowActive = overflow.some((item) => isActive(item.href))

  const moreClass = `inline-flex items-center gap-1 px-3 py-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-blue ${
    overflowActive || open ? 'text-primary-blue bg-blue-50' : 'text-gray-700 hover:text-primary-blue hover:bg-gray-50'
  }`
  const chevron = (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 20 20" fill="currentColor" className={`transition-transform ${open ? 'rotate-180' : ''}`}>
      <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
    </svg>
  )

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0 flex justify-center">
      {/* Invisible copies used only to measure link widths */}
      {/* Clipped to nothing so the copies never widen the page */}
      <div aria-hidden="true" className="invisible absolute left-0 top-0 h-0 w-0 overflow-hidden pointer-events-none">
        <div ref={measureRef} className="flex w-max whitespace-nowrap">
          {items.map((item) => (
            <span key={item.href} className={`${linkClass(item.href)} flex-none`}>
              {item.label}
            </span>
          ))}
        </div>
        <span className="flex w-max">
          <span ref={moreMeasureRef} className={`${moreClass} flex-none`}>
            More {chevron}
          </span>
        </span>
      </div>

      <ul className="flex items-center space-x-1 min-w-0">
        {visible.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className={linkClass(item.href)} aria-current={isActive(item.href) ? 'page' : undefined}>
              {item.label}
            </Link>
          </li>
        ))}
        {overflow.length > 0 && (
          <li className="relative">
            <button
              ref={buttonRef}
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen((v) => !v)}
              className={moreClass}
            >
              More<span className="sr-only"> pages</span> {chevron}
            </button>
            {open && (
              <div
                ref={panelRef}
                id={panelId}
                className="absolute right-0 top-full mt-2 min-w-[12rem] rounded-xl border border-gray-100 bg-white py-2 shadow-lg"
              >
                <ul>
                  {overflow.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={isActive(item.href) ? 'page' : undefined}
                        onClick={() => setOpen(false)}
                        className={`block px-4 py-2.5 text-sm font-medium whitespace-nowrap focus:outline-none focus-visible:bg-blue-50 ${
                          isActive(item.href) ? 'text-primary-blue bg-blue-50' : 'text-gray-700 hover:text-primary-blue hover:bg-gray-50'
                        }`}
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        )}
      </ul>
    </div>
  )
}
