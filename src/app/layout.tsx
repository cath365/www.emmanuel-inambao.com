import type { Metadata, Viewport } from 'next'
// Production deployment refresh: portfolio + AI quotation release
import { Analytics } from '@vercel/analytics/react'
import { BotIdClient } from 'botid/client'
import { BOT_PROTECTED_ROUTES } from '@/lib/bot-routes'
import './globals.css'
import Providers from '@/components/Providers'
import VisitorTracker from '@/components/ui/VisitorTracker'
import GoogleAnalytics from '@/components/ui/GoogleAnalytics'
import { generatePersonSchema, generateWebsiteSchema } from '@/lib/schema'
import { getInitialPortfolio } from '@/lib/portfolio-server'
import { SITE_URL as siteUrl } from '@/lib/site'
import { jsonLd } from '@/lib/seo'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#020617',
}

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: 'Emmanuel Inambao Engineering Portfolio',
  title: {
    default: 'Emmanuel Inambao | Robotics & IoT Engineer · Full-Stack Systems Developer · Technical Project Manager',
    template: '%s | Emmanuel Inambao',
  },
  description: 'Engineering portfolio of Emmanuel Inambao in Lusaka, Zambia — robotics, IoT, embedded systems, full-stack software and technical project management.',
  keywords: [
    'Emmanuel Inambao',
    'Robotics Engineer Zambia',
    'IoT Engineer Zambia',
    'Embedded Systems Engineer',
    'Full-Stack Developer Zambia',
    'Technical Project Manager',
    'IoT Developer Zambia',
    'Robotics Developer',
    'Embedded Systems',
    'ESP32',
    'Next.js Developer',
    'Industrial Automation',
    'AI Engineer',
    'Lusaka Zambia',
  ],
  authors: [{ name: 'Emmanuel Inambao', url: siteUrl }],
  creator: 'Emmanuel Inambao',
  category: 'technology',
  // No canonical, og:url or hreflang here: metadata is inherited by every page,
  // so a root canonical of "/" made pages without their own declare themselves
  // duplicates of the homepage. Each page sets these via pageMetadata() in
  // src/lib/seo.ts. The former "?lang=xx" alternates were removed because the
  // site has no translated URLs, and query-string hreflang is treated as duplicates.
  // Defaults for pages that set no OpenGraph of their own (e.g. 404):
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: 'Emmanuel Inambao Engineering Portfolio',
    title: 'Emmanuel Inambao | Robotics & IoT Engineer',
    description: 'Robotics, IoT, embedded systems, AI and full-stack software for real-world problems.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Emmanuel Inambao | Robotics & IoT Engineer',
    description: 'Robotics, IoT, embedded systems, AI and full-stack software for real-world problems.',
  },
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/icon-192.png',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const initialPortfolio = await getInitialPortfolio()
  const savedImage = (initialPortfolio.profile as { image?: unknown } | undefined)?.image
  const profileImage = typeof savedImage === 'string' && /^https:\/\//.test(savedImage) ? savedImage : undefined

  return (
    <html lang="en" className="scroll-smooth dark overflow-x-hidden" suppressHydrationWarning>
      <head>
        {/* Vercel BotID: proves the AI, voice and login requests come from a real browser. */}
        <BotIdClient protect={BOT_PROTECTED_ROUTES} />
        <link rel="manifest" href="/manifest.json" />
        <link rel="alternate" type="application/rss+xml" title="Emmanuel Inambao Blog" href="/api/rss" />
        <link rel="alternate" type="text/plain" title="Emmanuel Inambao — llms.txt" href="/llms.txt" />
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(generatePersonSchema({ image: profileImage }))} />
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(generateWebsiteSchema())} />
      </head>
      <body className="bg-[#F7F5EF] font-sans text-[#293442] dark:bg-dark-950 dark:text-dark-100">
        <Providers initialPortfolio={initialPortfolio}>
          {children}
          <VisitorTracker />
        </Providers>
        <Analytics />
        <GoogleAnalytics />
      </body>
    </html>
  )
}
