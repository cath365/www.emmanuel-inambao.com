import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'
import CapabilitySectorClient from '@/components/capabilities/CapabilitySectorClient'
import { capabilitySectorBySlug } from '@/lib/institutional-capabilities'

export const metadata: Metadata = pageMetadata({
  title: 'Government & Public-Sector ICT Capability',
  description: 'ICT systems, digital services, systems integration, monitoring, field technology, documentation and institutional delivery capability for public-sector organizations.',
  path: '/capabilities/government',
})

export default function GovernmentCapabilityPage() {
  return <CapabilitySectorClient sector={capabilitySectorBySlug.government} />
}
