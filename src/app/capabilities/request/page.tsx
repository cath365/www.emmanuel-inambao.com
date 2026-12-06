import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'
import InstitutionalRequestClient from './InstitutionalRequestClient'

export const metadata: Metadata = pageMetadata({
  title: 'Institutional Project / RFQ Brief',
  description: 'Submit a structured government, aviation, corporate or institutional engineering project brief for technical review.',
  path: '/capabilities/request',
})

export default function InstitutionalRequestPage() {
  return <InstitutionalRequestClient />
}
