import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'
import CapabilitySectorClient from '@/components/capabilities/CapabilitySectorClient'
import { capabilitySectorBySlug } from '@/lib/institutional-capabilities'

export const metadata: Metadata = pageMetadata({
  title: 'Aviation & High-Reliability Systems Capability',
  description: 'Embedded monitoring, telemetry, asset tracking, operational software and non-flight-critical connected systems for aviation-adjacent operations.',
  path: '/capabilities/aviation',
})

export default function AviationCapabilityPage() {
  return <CapabilitySectorClient sector={capabilitySectorBySlug.aviation} />
}
