import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'

// The page itself is a client component and cannot export metadata.
export const metadata: Metadata = pageMetadata({
  title: 'Start an Engineering Project',
  description:
    'Describe your robotics, IoT, embedded or software project — requirements, constraints and timeline — and get a structured technical response from Emmanuel Inambao.',
  path: '/start-project',
})

export default function StartProjectLayout({ children }: { children: React.ReactNode }) {
  return children
}
