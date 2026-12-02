import { Metadata } from 'next'
import Link from 'next/link'
import { FeatureGate } from '@/lib/use-feature'
import { DonationEmail } from '@/components/layout/donation-email'

export const metadata: Metadata = {
  title: 'Donate | ABCC',
  description: 'Support the Ambedkarite Buddhist Community of Canada. Your donation helps us celebrate our heritage, build community, and advance Dr. Ambedkar\'s ideals.',
  openGraph: {
    title: 'Donate | ABCC',
    description: 'Support ABCC through secure Interac e-Transfer donations',
    type: 'website',
    url: 'https://www.ambedkaritebuddhist.org/donations',
    images: [{ url: 'https://www.ambedkaritebuddhist.org/images/logo.png', width: 1200, height: 630 }],
  },
  keywords: ['donate', 'fundraise', 'support', 'ABCC', 'nonprofit', 'charity'],
}

export default function Page() {
  return (
    <div className="min-h-screen bg-white">
      <FeatureGate feature="donations" fallback={<DonationsClosed />}>
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <h1 className="text-4xl md:text-5xl font-bold text-text-dark mb-12">Support Our Community</h1>

        {/* How to Donate Section */}
        <div className="mb-16">
          <h2 className="text-3xl font-bold text-text-dark mb-6">How to Donate</h2>
          <div className="bg-gray-50 rounded-lg p-8 border border-gray-200">
            <p className="text-lg text-gray-700 mb-4">
              We accept donations via <strong>Interac e-Transfer</strong> — secure, instant, and direct.
            </p>
            <p className="text-lg text-gray-700 mb-4">
              Send your e-transfers to <strong><DonationEmail /></strong> - instructions will follow after you submit.
            </p>
            <p className="text-base text-gray-600">
              ABCC is a registered non-profit in Ontario. A donation acknowledgment will be provided by email. Please note: as a non-profit corporation, ABCC is not currently a registered charity with CRA and cannot issue official tax receipts at this time. We are working toward registered charity status.
            </p>
          </div>
        </div>

        {/* Donation Instructions Section */}
        <div>
          <h2 className="text-3xl font-bold text-text-dark mb-6">Donation Instructions</h2>
          <ol className="space-y-4">
            <li className="flex gap-4">
              <span className="flex-shrink-0 w-8 h-8 rounded-full bg-primary-saffron text-white flex items-center justify-center font-bold">
                1
              </span>
              <span className="text-lg text-gray-700 pt-1">Fill out the donation form.</span>
            </li>
            <li className="flex gap-4">
              <span className="flex-shrink-0 w-8 h-8 rounded-full bg-primary-saffron text-white flex items-center justify-center font-bold">
                2
              </span>
              <span className="text-lg text-gray-700 pt-1">
                Open your banking app and send an Interac e-Transfer to: <strong><DonationEmail /></strong>
              </span>
            </li>
            <li className="flex gap-4">
              <span className="flex-shrink-0 w-8 h-8 rounded-full bg-primary-saffron text-white flex items-center justify-center font-bold">
                3
              </span>
              <span className="text-lg text-gray-700 pt-1">
                In the message/note field, include your full name and <strong>&quot;ABCC Donation.&quot;</strong>
              </span>
            </li>
          </ol>
          <p className="mt-8 text-lg text-gray-700 p-6 bg-blue-50 rounded-lg border border-primary-blue/20">
            You&apos;ll receive a confirmation email from ABCC once your donation is received.
          </p>
        </div>
      </section>
      </FeatureGate>
    </div>
  )
}

function DonationsClosed() {
  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center">
      <h1 className="text-3xl md:text-4xl font-bold text-text-dark mb-4">Donations are paused</h1>
      <p className="text-lg text-gray-700">
        We are not accepting donations through the website at the moment. Thank you for your support.{' '}
        <Link href="/contact" className="text-primary-blue font-semibold underline">Contact us</Link> if you have any questions.
      </p>
    </section>
  )
}
