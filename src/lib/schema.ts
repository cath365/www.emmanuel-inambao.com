// JSON-LD structured data (schema.org). Only facts stated elsewhere on the site
// are included: no ratings, awards, client counts or credentials.
import { SITE_URL } from '@/lib/site'
import { PERSON_ID, PERSON_NAME, WEBSITE_ID, absoluteUrl } from '@/lib/seo'
import type { CaseStudy } from '@/lib/case-studies'
import { MATURITY_LABELS, resolveMaturity } from '@/lib/case-studies'
import type { Project } from '@/lib/project-catalog'

const SAME_AS = [
  'https://github.com/cath365',
  'https://www.linkedin.com/in/emmanuelinambaob',
  'https://www.tiktok.com/@denuel29',
  'https://www.youtube.com/@InamTechOfficial',
]

const personRef = { '@id': PERSON_ID }

export function generatePersonSchema(options: { image?: string } = {}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    '@id': PERSON_ID,
    name: PERSON_NAME,
    description:
      'Robotics & IoT Engineer, Full-Stack Systems Developer and Technical Project Manager based in Lusaka, Zambia',
    jobTitle: 'Robotics & IoT Engineer | Full-Stack Systems Developer | Technical Project Manager',
    url: SITE_URL,
    ...(options.image ? { image: options.image } : {}),
    // Email only: a phone number in machine-readable markup is harvested by
    // scrapers. The number is still shown to people on the contact pages.
    email: 'mailto:denuelinambao@gmail.com',
    nationality: { '@type': 'Country', name: 'Zambia' },
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Lusaka',
      addressCountry: 'ZM',
    },
    // Tells search engines these profiles belong to the same person.
    sameAs: SAME_AS,
    knowsAbout: [
      'Robotics',
      'Embedded Systems',
      'Internet of Things (IoT)',
      'Artificial Intelligence',
      'ESP32',
      'Arduino',
      'Full-Stack Development',
      'Mobile Application Development',
      'Technical Project Management',
      'Project-Based STEM Programmes',
      'Industrial Automation',
    ],
  }
}

export function generateWebsiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: 'Emmanuel Inambao Engineering Portfolio',
    url: SITE_URL,
    inLanguage: 'en',
    description:
      'Engineering portfolio of Emmanuel Inambao — robotics, IoT, embedded systems, AI and full-stack software.',
    author: personRef,
    publisher: personRef,
  }
}

export function generateProfessionalServiceSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfessionalService',
    '@id': `${SITE_URL}/#service`,
    name: 'Emmanuel Inambao — Engineering & Systems Development',
    description:
      'Robotics, embedded systems, IoT, full-stack software and technical project delivery, from Lusaka, Zambia, for local and remote international engagements.',
    url: absoluteUrl('/hire'),
    founder: personRef,
    provider: personRef,
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Lusaka',
      addressCountry: 'ZM',
    },
    // Matches the /hire page, which offers remote and contract work worldwide.
    areaServed: [{ '@type': 'Country', name: 'Zambia' }, 'Worldwide'],
    knowsAbout: [
      'Embedded Systems Development',
      'IoT Solutions',
      'Robotics',
      'Industrial Automation',
      'Web Application Development',
      'Mobile Application Development',
      'Technical Project Management',
      'STEM Project Planning',
    ],
  }
}

/** A portfolio project as a CreativeWork, with its real status. */
export function generateProjectSchema(project: Project) {
  const url = absoluteUrl('/projects/' + project.id)
  return {
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    '@id': url + '#work',
    name: project.title,
    description: project.purpose,
    url,
    creator: personRef,
    ...(project.status ? { creativeWorkStatus: project.status } : {}),
    ...(project.techStack?.length ? { keywords: project.techStack.join(', ') } : {}),
    ...(project.image && /^https?:\/\//.test(project.image)
      ? { image: project.image }
      : project.image
        ? { image: absoluteUrl(project.image.startsWith('/') ? project.image : '/' + project.image) }
        : {}),
    ...(project.githubUrl ? { codeRepository: project.githubUrl } : {}),
  }
}

/** A case study as a TechArticle about the project it documents. */
export function generateCaseStudySchema(study: CaseStudy) {
  const url = absoluteUrl('/case-studies/' + study.slug)
  const maturity = resolveMaturity(study)
  return {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    '@id': url + '#article',
    headline: study.title,
    alternativeHeadline: study.subtitle,
    description: study.overview,
    url,
    mainEntityOfPage: url,
    inLanguage: 'en',
    author: personRef,
    publisher: personRef,
    ...(study.technologies?.length ? { keywords: study.technologies.join(', ') } : {}),
    about: {
      '@type': 'CreativeWork',
      name: study.title,
      creativeWorkStatus: maturity ? `${MATURITY_LABELS[maturity]} (${study.status})` : study.status,
    },
  }
}
