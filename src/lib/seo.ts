// Page-level metadata and structured data, so every page states its own
// canonical URL, og:url and titles instead of inheriting the homepage's.
//
// Why this exists: the root layout used to set `alternates.canonical: '/'` and
// `openGraph.url: <home>`. Next.js metadata is inherited per top-level key, so
// any page that did not override them (e.g. /projects, /blog, /start-project)
// declared itself a duplicate of the homepage and shared as the homepage.
import type { Metadata } from 'next'
import { SITE_URL, SITE_NAME } from '@/lib/site'

export const PERSON_NAME = 'Emmanuel Inambao'
export const PERSON_ID = `${SITE_URL}/#person`
export const WEBSITE_ID = `${SITE_URL}/#website`

interface PageMetadataInput {
  /** Page title without the "| Emmanuel Inambao" suffix; the layout template adds it. */
  title: string
  description: string
  /** Path starting with "/", e.g. "/projects/smart-walking-stick". */
  path: string
  type?: 'website' | 'article' | 'profile'
  publishedTime?: string
  tags?: string[]
  /** Use for drafts and utility pages that must not be indexed. */
  noIndex?: boolean
  /** Set true when `title` already contains the name and must not get the suffix. */
  absoluteTitle?: boolean
}

// A page that sets its own `openGraph` loses the image Next.js generates from
// app/opengraph-image.tsx for the root, so every page names it explicitly.
const DEFAULT_SHARE_IMAGE = {
  url: '/opengraph-image',
  width: 1200,
  height: 630,
  alt: 'Emmanuel Inambao: Robotics & IoT Engineer, Full-Stack Systems Developer',
}

function withSuffix(title: string) {
  return title.includes(PERSON_NAME) ? title : `${title} | ${PERSON_NAME}`
}

/** Collapses whitespace and trims to a search-snippet-friendly length. */
export function clipDescription(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max - 1)
  return cut.slice(0, cut.lastIndexOf(' ') > 80 ? cut.lastIndexOf(' ') : cut.length) + '…'
}

export function pageMetadata(input: PageMetadataInput): Metadata {
  const description = clipDescription(input.description)
  const fullTitle = withSuffix(input.title)

  return {
    title: input.absoluteTitle ? { absolute: input.title } : input.title,
    description,
    alternates: { canonical: input.path },
    openGraph: {
      type: input.type || 'website',
      url: input.path,
      siteName: SITE_NAME,
      locale: 'en_US',
      title: fullTitle,
      description,
      images: [DEFAULT_SHARE_IMAGE],
      ...(input.type === 'article'
        ? {
            authors: [PERSON_NAME],
            ...(input.publishedTime ? { publishedTime: input.publishedTime } : {}),
            ...(input.tags?.length ? { tags: input.tags } : {}),
          }
        : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
      images: [DEFAULT_SHARE_IMAGE.url],
    },
    ...(input.noIndex ? { robots: { index: false, follow: false } } : {}),
  }
}

/** Absolute URL for a site path, for use inside JSON-LD. */
export function absoluteUrl(path: string) {
  return `${SITE_URL}${path === '/' ? '' : path}`
}

/**
 * Serialises JSON-LD for a <script> tag. Escapes "<" so admin-entered text such
 * as "</script>" cannot break out of the script element.
 */
export function jsonLd(data: unknown) {
  return { __html: JSON.stringify(data).replace(/</g, '\\u003c') }
}
