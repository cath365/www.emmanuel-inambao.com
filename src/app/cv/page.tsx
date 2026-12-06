import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'
import CVClient from './CVClient'

export const metadata: Metadata = pageMetadata({
  title: 'Curriculum Vitae',
  description:
    'Curriculum vitae of Emmanuel Inambao — Robotics & IoT Engineer, Full-Stack Systems Developer and Technical Project Manager in Lusaka, Zambia.',
  path: '/cv',
  type: 'profile',
})

export default function CVPage() {
  return <CVClient />
}
