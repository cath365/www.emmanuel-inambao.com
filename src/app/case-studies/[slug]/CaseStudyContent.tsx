'use client'

import { motion } from 'framer-motion'
import Link from 'next/link'
import { ArrowLeft, ArrowUpRight, CheckCircle2, Network, Wrench, Gauge, EyeOff } from 'lucide-react'
import {
  MATURITY_LABELS,
  resolveMaturity,
  safeHttpUrl,
  type CaseStudy,
  type CaseStudyMedia,
} from '@/lib/case-studies'

const CARD = 'rounded-2xl border border-dark-800 bg-dark-900/55 p-6'

function hasItems(items?: string[]): items is string[] {
  return Array.isArray(items) && items.length > 0
}

/** A titled bullet list. Renders nothing when there is nothing documented. */
function ListCard({ title, items }: { title: string; items?: string[] }) {
  if (!hasItems(items)) return null
  return (
    <div className={CARD}>
      <h2 className="text-xl font-bold text-white">{title}</h2>
      <ul className="mt-3 space-y-3">
        {items.map((item) => (
          <li key={item} className="text-sm leading-6 text-dark-300">
            • {item}
          </li>
        ))}
      </ul>
    </div>
  )
}

function TextCard({ title, text }: { title: string; text?: string }) {
  if (!text?.trim()) return null
  return (
    <div className={CARD}>
      <h2 className="text-xl font-bold text-white">{title}</h2>
      <p className="mt-3 text-sm leading-7 text-dark-300">{text}</p>
    </div>
  )
}

/** Lays out whichever of its children actually rendered, 1–3 per row. */
function CardRow({ children }: { children: React.ReactNode[] }) {
  const present = children.filter(Boolean)
  if (present.length === 0) return null
  const cols = present.length >= 3 ? 'lg:grid-cols-3' : present.length === 2 ? 'lg:grid-cols-2' : ''
  return <section className={`mt-6 grid gap-6 ${cols}`}>{present}</section>
}

function youTubeEmbed(url: string): string | null {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, '')
    let id = ''
    if (host === 'youtu.be') id = u.pathname.slice(1)
    else if (host === 'youtube.com' || host === 'm.youtube.com') {
      id = u.searchParams.get('v') || (u.pathname.startsWith('/shorts/') ? u.pathname.split('/')[2] : '')
    }
    return /^[\w-]{6,}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null
  } catch {
    return null
  }
}

function MediaItem({ item }: { item: CaseStudyMedia }) {
  const url = safeHttpUrl(item.url)
  if (!url) return null
  const caption = item.caption?.trim()

  let body: React.ReactNode
  if (item.type === 'video') {
    const embed = youTubeEmbed(url)
    body = embed ? (
      <iframe
        src={embed}
        title={caption || 'Project video'}
        className="aspect-video w-full"
        loading="lazy"
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    ) : (
      <video src={url} controls preload="metadata" className="aspect-video w-full bg-black" />
    )
  } else {
    body = (
      // Admin-supplied URLs can be on any host, so next/image's domain allow-list does not fit here.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt={caption || 'Project photograph'} loading="lazy" className="w-full object-cover" />
    )
  }

  return (
    <figure className="overflow-hidden rounded-xl border border-dark-800 bg-dark-950/60">
      {body}
      {caption && <figcaption className="px-4 py-3 text-sm text-dark-400">{caption}</figcaption>}
    </figure>
  )
}

export default function CaseStudyContent({ study }: { study: CaseStudy }) {
  const maturity = resolveMaturity(study)
  const links = (study.links || [])
    .map((link) => ({ ...link, href: safeHttpUrl(link.href) }))
    .filter((link): link is { label: string; href: string } => Boolean(link.href))
  const media = (study.media || []).filter((item) => safeHttpUrl(item?.url))

  return (
    <main className="min-h-screen bg-dark-950 pb-20 pt-24">
      <article className="section-container max-w-6xl">
        <Link href="/case-studies" className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-dark-400 hover:text-primary-300">
          <ArrowLeft className="h-4 w-4" /> All case studies
        </Link>

        {study.draft && (
          <div className="mb-8 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            <EyeOff className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              <strong>Draft preview.</strong> Only you can see this page because you are logged in as admin. It is not
              public and not in the sitemap until you publish it from the admin Case Studies tab.
            </p>
          </div>
        )}

        <motion.header initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className="max-w-5xl">
          <div className="flex flex-wrap gap-2">
            {maturity && (
              <span className="rounded-full border border-accent-400/30 bg-accent-500/10 px-3 py-1 text-xs font-semibold text-accent-300">
                Maturity: {MATURITY_LABELS[maturity]}
              </span>
            )}
            <span className="rounded-full border border-primary-400/25 bg-primary-500/10 px-3 py-1 text-xs font-semibold text-primary-300">{study.status}</span>
            {study.projectType && <span className="rounded-full border border-dark-700 bg-dark-900 px-3 py-1 text-xs font-medium text-dark-300">{study.projectType}</span>}
            {study.organization && <span className="rounded-full border border-dark-700 bg-dark-900 px-3 py-1 text-xs font-medium text-dark-300">{study.organization}</span>}
          </div>
          <p className="mt-3 text-sm font-semibold uppercase tracking-[0.14em] text-accent-400">Role: {study.role}</p>
          {study.contribution && <p className="mt-1 text-sm text-dark-500">Contribution: {study.contribution}</p>}
          <h1 className="mt-5 text-4xl font-bold text-white sm:text-5xl lg:text-6xl">{study.title}</h1>
          <p className="mt-5 max-w-4xl text-lg leading-relaxed text-dark-300 sm:text-xl">{study.subtitle}</p>
          <p className="mt-3 text-sm text-dark-500">{study.timeline}</p>
        </motion.header>

        {/* 1. Overview */}
        <section className="mt-10 rounded-2xl border border-dark-800 bg-dark-900/55 p-6 sm:p-8">
          <h2 className="text-2xl font-bold text-white">Overview</h2>
          <p className="mt-4 max-w-4xl leading-relaxed text-dark-300">{study.overview}</p>
          {links.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-3">
              {links.map((link) => (
                <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" className="btn-primary">
                  {link.label} <ArrowUpRight className="h-4 w-4" />
                </a>
              ))}
            </div>
          )}
        </section>

        {/* 2. Problem, objectives, requirements, planning */}
        <CardRow>
          {[
            study.context?.trim() && <TextCard key="context" title="Problem & context" text={study.context} />,
            hasItems(study.objectives) && <ListCard key="objectives" title="Engineering objectives" items={study.objectives} />,
          ]}
        </CardRow>
        <CardRow>
          {[
            hasItems(study.requirements) && <ListCard key="req" title="Requirements" items={study.requirements} />,
            hasItems(study.planning) && <ListCard key="plan" title="Project planning" items={study.planning} />,
          ]}
        </CardRow>

        {/* 3. Results */}
        {study.results.length > 0 && (
          <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {study.results.map((result) => (
              <div key={result.label} className="rounded-2xl border border-dark-800 bg-dark-900/55 p-5">
                <Gauge className="h-5 w-5 text-primary-400" />
                <div className="mt-4 text-2xl font-bold text-white">{result.value}</div>
                <div className="mt-1 text-sm font-semibold text-primary-300">{result.label}</div>
                <p className="mt-2 text-xs leading-relaxed text-dark-500">{result.description}</p>
              </div>
            ))}
          </section>
        )}

        {/* 4. Challenges and solution */}
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-dark-800 bg-dark-900/55 p-6 sm:p-8">
            <div className="flex items-center gap-3"><Wrench className="h-5 w-5 text-red-400" /><h2 className="text-2xl font-bold text-white">Engineering challenges</h2></div>
            <ul className="mt-5 space-y-4">
              {study.challenge.map((item) => (
                <li key={item} className="flex items-start gap-3 text-dark-300">
                  <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-red-400" /> {item}
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-dark-800 bg-dark-900/55 p-6 sm:p-8">
            <div className="flex items-center gap-3"><CheckCircle2 className="h-5 w-5 text-green-400" /><h2 className="text-2xl font-bold text-white">Solution</h2></div>
            <ul className="mt-5 space-y-4">
              {study.solution.map((item) => (
                <li key={item} className="flex items-start gap-3 text-dark-300">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-400" /> {item}
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* 5. Architecture */}
        {hasItems(study.architecture) && (
          <section className="mt-6 rounded-2xl border border-dark-800 bg-dark-900/55 p-6 sm:p-8">
            <div className="flex items-center gap-3"><Network className="h-5 w-5 text-accent-400" /><h2 className="text-2xl font-bold text-white">System architecture</h2></div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {study.architecture.map((item, index) => (
                <div key={item} className="rounded-xl border border-dark-800 bg-dark-950/60 p-4">
                  <span className="text-xs font-semibold text-primary-400">{String(index + 1).padStart(2, '0')}</span>
                  <p className="mt-2 font-medium text-dark-200">{item}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 6. Hardware, protocols, data & APIs */}
        <CardRow>
          {[
            hasItems(study.hardware) && <ListCard key="hw" title="Hardware components" items={study.hardware} />,
            hasItems(study.protocols) && <ListCard key="proto" title="Communication protocols" items={study.protocols} />,
            hasItems(study.dataArchitecture) && <ListCard key="data" title="Database & API architecture" items={study.dataArchitecture} />,
          ]}
        </CardRow>

        {/* 7. Software technologies */}
        {hasItems(study.technologies) && (
          <section className="mt-6 rounded-2xl border border-dark-800 bg-dark-900/55 p-6 sm:p-8">
            <h2 className="text-2xl font-bold text-white">Software & technology stack</h2>
            <div className="mt-5 flex flex-wrap gap-2">
              {study.technologies.map((tech) => <span key={tech} className="tech-badge">{tech}</span>)}
            </div>
          </section>
        )}

        {/* 8. Implementation and decisions */}
        <CardRow>
          {[
            hasItems(study.implementation) && <ListCard key="impl" title="Implementation details" items={study.implementation} />,
            hasItems(study.decisions) && <ListCard key="dec" title="Engineering decisions" items={study.decisions} />,
          ]}
        </CardRow>

        {/* 9. Photos and videos */}
        {media.length > 0 && (
          <section className="mt-6 rounded-2xl border border-dark-800 bg-dark-900/55 p-6 sm:p-8">
            <h2 className="text-2xl font-bold text-white">Demonstrations, photographs & video</h2>
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {media.map((item) => <MediaItem key={item.url} item={item} />)}
            </div>
          </section>
        )}

        {/* 10. Testing, outcome, deployment status, future work */}
        <CardRow>
          {[
            hasItems(study.testing) && <ListCard key="test" title="Testing & validation" items={study.testing} />,
            study.outcome?.trim() && <TextCard key="outcome" title="Outcome" text={study.outcome} />,
            study.deploymentStatus?.trim() && <TextCard key="deploy" title="Current deployment status" text={study.deploymentStatus} />,
          ]}
        </CardRow>
        <CardRow>
          {[hasItems(study.futureImprovements) && <ListCard key="future" title="Future improvements" items={study.futureImprovements} />]}
        </CardRow>

        <section className="mt-12 rounded-2xl border border-primary-500/20 bg-primary-950/30 p-7 sm:p-9">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary-400">Collaboration</p>
          <h2 className="mt-3 text-3xl font-bold text-white">Working on a system with similar requirements?</h2>
          <p className="mt-3 max-w-2xl text-dark-300">Share the problem, hardware constraints, software requirements and deployment environment.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/#contact" className="btn-primary">Discuss a collaboration</Link>
            <Link href="/start-project" className="btn-secondary">Start a project</Link>
          </div>
        </section>
      </article>
    </main>
  )
}
