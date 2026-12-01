'use client'

import Link from 'next/link'
import { useSession, signOut } from 'next-auth/react'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { DonateModal } from './donate-modal'
import { fetchOrgSettings } from '@/lib/org-settings-client'
import { useFeature } from '@/lib/use-feature'

export function Navigation() {
  const { data: session, status } = useSession()
  const pathname = usePathname()
  const [sessionState, setSessionState] = useState(session)
  const [orgLine1, setOrgLine1] = useState('Ambedkarite Buddhist')
  const [orgLine2, setOrgLine2] = useState('Community Of Canada (ABCC)')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [donateOpen, setDonateOpen] = useState(false)
  const donationsEnabled = useFeature('donations') === true
  const electionsEnabled = useFeature('elections') === true

  useEffect(() => {
    fetchOrgSettings<{ shortName?: string; orgName?: string }>()
      .then((data) => {
        const name = data.settings?.orgName ?? ''
        if (!name) return
        // Always split after the first 2 words: "Ambedkarite Buddhist" / "Community of Canada"
        const words = name.split(' ')
        setOrgLine1(words.slice(0, 2).join(' '))
        setOrgLine2(words.slice(2).join(' '))
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    setSessionState(session)
  }, [session, status])

  // Close mobile menu on route change
  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  const isAdmin = sessionState?.user?.role === 'ADMIN'
  const showSignIn = status === 'unauthenticated' && pathname !== '/auth/login'
  const signInHref = `/auth/login?callbackUrl=${encodeURIComponent(pathname || '/')}`

  const isActive = (href: string) => pathname === href

  const navLinkClass = (href: string) =>
    `px-3 py-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors ${
      isActive(href) ? 'text-primary-blue bg-blue-50' : 'text-gray-700 hover:text-primary-blue hover:bg-gray-50'
    }`

  const mobileNavLinkClass = (href: string) =>
    `block px-4 py-3 text-sm font-medium transition-colors rounded-md ${
      isActive(href) ? 'text-primary-blue bg-blue-50' : 'text-gray-700 hover:text-primary-blue hover:bg-gray-50'
    }`

  const NAV_LINKS = [
    { href: '/', label: 'Home' },
    { href: '/about', label: 'About' },
    { href: '/ambedkar', label: 'Dr. Ambedkar' },
    { href: '/events', label: 'Events' },
    { href: '/gallery', label: 'Gallery' },
    { href: '/contact', label: 'Contact' },
  ]

  return (
  <>
    <nav className="fixed top-0 left-0 right-0 z-50 bg-white/95 backdrop-blur-sm shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-20">
          {/* Logo */}
          <Link href="/" className="flex-shrink-0 flex items-center gap-2 font-poppins font-bold text-primary-blue">
            <img src="/images/logo.png" alt="ABCC logo" className="w-11 h-11 rounded-none object-contain flex-shrink-0" />
            <span className="flex flex-col leading-tight">
              <span className="text-base md:text-lg font-bold">{orgLine1}</span>
              <span className="text-xs md:text-sm font-semibold text-primary-blue/80">{orgLine2}</span>
            </span>
          </Link>

          {/* Desktop nav */}
          <div className="hidden xl:flex items-center space-x-1">
            {NAV_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className={navLinkClass(link.href)}>
                {link.label}
              </Link>
            ))}
            {sessionState && (
              <>
                {electionsEnabled && <Link href="/elections" className={navLinkClass('/elections')}>Elections</Link>}
                <Link href="/profile" className={navLinkClass('/profile')}>Profile</Link>
                {isAdmin && (
                  <Link href="/dashboard" className={navLinkClass('/dashboard')}>Dashboard</Link>
                )}
              </>
            )}
          </div>

          {/* Desktop actions */}
          <div className="hidden xl:flex items-center space-x-2">
            {donationsEnabled && (
              <button
                onClick={() => setDonateOpen(true)}
                className="px-4 py-2 whitespace-nowrap text-sm font-semibold text-white bg-primary-saffron hover:bg-primary-saffron/90 rounded-md transition-colors"
              >
                🪷 Donate
              </button>
            )}
            {sessionState && (
              <>
                {/* Shown only on wide screens so the menu fits at 1280px (Profile is next to it) */}
                <span className="hidden 2xl:inline text-sm text-gray-700 max-w-[120px] truncate">
                  {sessionState?.user?.name || sessionState?.user?.email}
                </span>
                <button
                  onClick={() => void signOut({ callbackUrl: '/' })}
                  title={`Signed in as ${sessionState?.user?.name || sessionState?.user?.email || ''}`}
                  className="px-4 py-2 whitespace-nowrap text-sm font-medium text-white bg-primary-blue hover:bg-primary-blue/90 rounded-md transition-colors"
                >
                  Sign Out
                </button>
              </>
            )}
            {showSignIn && (
              <Link
                href={signInHref}
                className="px-4 py-2 whitespace-nowrap text-sm font-medium text-white bg-primary-blue hover:bg-primary-blue/90 rounded-md transition-colors"
              >
                Sign In
              </Link>
            )}
          </div>

          {/* Mobile: hamburger */}
          <div className="flex xl:hidden items-center gap-2">
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle menu"
              aria-expanded={mobileOpen}
              className="p-2 rounded-md text-gray-700 hover:bg-gray-50 transition-colors"
            >
              {mobileOpen ? (
                <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                  <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="xl:hidden border-t border-gray-100 bg-white px-4 py-3 space-y-1 shadow-lg">
          {NAV_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className={mobileNavLinkClass(link.href)}>
              {link.label}
            </Link>
          ))}
          {sessionState && (
            <>
              {electionsEnabled && <Link href="/elections" className={mobileNavLinkClass('/elections')}>Elections</Link>}
              <Link href="/profile" className={mobileNavLinkClass('/profile')}>Profile</Link>
              {isAdmin && (
                <Link href="/dashboard" className={mobileNavLinkClass('/dashboard')}>Dashboard</Link>
              )}
            </>
          )}
          <div className="pt-2 border-t border-gray-100 mt-2">
            {donationsEnabled && (
              <button
                onClick={() => { setMobileOpen(false); setDonateOpen(true) }}
                className="block w-full text-center px-4 py-2.5 text-sm font-semibold text-white bg-primary-saffron hover:bg-primary-saffron/90 rounded-md transition-colors mb-2"
              >
                🪷 Donate
              </button>
            )}
            {sessionState && (
              <button
                onClick={() => void signOut({ callbackUrl: '/' })}
                className="block w-full text-center px-4 py-2.5 text-sm font-medium text-white bg-primary-blue hover:bg-primary-blue/90 rounded-md transition-colors"
              >
                Sign Out
              </button>
            )}
            {showSignIn && (
              <Link
                href={signInHref}
                className="block w-full text-center px-4 py-2.5 text-sm font-medium text-white bg-primary-blue hover:bg-primary-blue/90 rounded-md transition-colors"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      )}
    </nav>
    {donationsEnabled && <DonateModal open={donateOpen} onClose={() => setDonateOpen(false)} />}
  </>
  )
}
