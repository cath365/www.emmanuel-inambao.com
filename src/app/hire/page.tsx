import type { Metadata } from 'next'
import { jsonLd, pageMetadata } from '@/lib/seo'
import { generateProfessionalServiceSchema } from '@/lib/schema'
import HireClient from './HireClient'

export const metadata: Metadata = pageMetadata({
  title: 'Hire Emmanuel Inambao | Embedded Systems, IoT, Robotics & Full-Stack Engineering',
  absoluteTitle: true,
  description: 'Review Emmanuel Inambao’s engineering capabilities, proof-of-work and collaboration options for remote roles, contract projects and technical partnerships worldwide.',
  path: '/hire',
})

export default function HirePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(generateProfessionalServiceSchema())} />
      <HireClient />
    </>
  )
}
