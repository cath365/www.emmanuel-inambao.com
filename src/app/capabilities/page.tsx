import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'
import CapabilitiesClient from './CapabilitiesClient'

export const metadata: Metadata = pageMetadata({
  title: 'Engineering & Digital Systems Capability',
  description: 'Institutional engineering capability across embedded systems, IoT, digital applications, systems integration, monitoring, offline field systems and technical handover.',
  path: '/capabilities',
})

export default function CapabilitiesPage() {
  return <CapabilitiesClient />
}
