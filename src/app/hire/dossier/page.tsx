import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'
import DossierClient from './DossierClient'

export const metadata: Metadata = pageMetadata({
  title: 'Resume',
  description: 'Professional resume of Emmanuel Inambao — Robotics & IoT Engineer, Full-Stack Systems Developer and Technical Project Manager.',
  path: '/hire/dossier',
  type: 'profile',
})

export default function DossierPage() {
  return <DossierClient />
}
