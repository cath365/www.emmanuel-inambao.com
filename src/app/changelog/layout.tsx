import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'

// The page itself is a client component and cannot export metadata.
export const metadata: Metadata = pageMetadata({
  title: 'Changelog',
  description: 'Release history of the Emmanuel Inambao engineering portfolio.',
  path: '/changelog',
})

export default function ChangelogLayout({ children }: { children: React.ReactNode }) {
  return children
}
