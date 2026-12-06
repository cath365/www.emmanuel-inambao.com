'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Eye, EyeOff, ExternalLink, RefreshCw, RotateCcw, Save, Sparkles, Trash2 } from 'lucide-react'
import { useProjects } from '@/lib/projects'
import {
  caseStudies as builtInStudies,
  MATURITY_LABELS,
  MATURITY_ORDER,
  resolveMaturity,
  type CaseStudy,
  type CaseStudyMaturity,
  type CaseStudyMedia,
} from '@/lib/case-studies'
import { generateCaseStudy, publishCaseStudy } from '@/lib/case-study-publishing'

const INPUT =
  'w-full rounded-lg border border-dark-700 bg-dark-900 px-3 py-2.5 text-sm text-white outline-none focus:border-primary-500'

// Every "one per line" field, in the order it appears in the editor.
const LIST_FIELDS = [
  ['objectives', 'Engineering objectives'],
  ['requirements', 'Requirements'],
  ['planning', 'Project planning'],
  ['challenge', 'Engineering challenges'],
  ['solution', 'Solution'],
  ['architecture', 'System architecture · one stage per line'],
  ['hardware', 'Hardware components'],
  ['protocols', 'Communication protocols'],
  ['dataArchitecture', 'Database & API architecture'],
  ['technologies', 'Software technologies'],
  ['implementation', 'Implementation details'],
  ['decisions', 'Engineering decisions · "Decision — reason"'],
  ['testing', 'Testing & validation'],
  ['futureImprovements', 'Future improvements'],
] as const

type ListField = (typeof LIST_FIELDS)[number][0]
type ListTexts = Record<ListField, string>

function linesToArray(value: string) {
  return value.split('\n').map((item) => item.trim()).filter(Boolean)
}

function resultsToText(results: CaseStudy['results']) {
  return results.map((item) => [item.value, item.label, item.description].join(' | ')).join('\n')
}

function textToResults(value: string): CaseStudy['results'] {
  return linesToArray(value)
    .map((line) => {
      const [metric = 'Documented', label = 'Outcome', ...rest] = line.split('|').map((item) => item.trim())
      return {
        value: metric || 'Documented',
        label: label || 'Outcome',
        description: rest.join(' | ') || 'Documented project outcome.',
      }
    })
    .slice(0, 4)
}

function mediaToText(media?: CaseStudyMedia[]) {
  return (media || []).map((item) => [item.type, item.url, item.caption].join(' | ')).join('\n')
}

function textToMedia(value: string): CaseStudyMedia[] {
  return linesToArray(value)
    .map((line) => {
      const [type = '', url = '', ...rest] = line.split('|').map((item) => item.trim())
      return {
        type: type.toLowerCase() === 'video' ? 'video' : 'image',
        url,
        caption: rest.join(' | '),
      } as CaseStudyMedia
    })
    .filter((item) => /^https?:\/\//i.test(item.url))
}

function listsFrom(study: CaseStudy): ListTexts {
  return Object.fromEntries(
    LIST_FIELDS.map(([field]) => [field, ((study[field] as string[] | undefined) || []).join('\n')])
  ) as ListTexts
}

const builtInSlugs = new Set(builtInStudies.map((study) => study.slug))

export default function CaseStudyManager() {
  const { projects } = useProjects()
  const [savedStudies, setSavedStudies] = useState<CaseStudy[]>([])
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [draft, setDraft] = useState<CaseStudy | null>(null)
  const [lists, setLists] = useState<ListTexts>(() => listsFrom({ results: [] } as unknown as CaseStudy))
  const [resultsText, setResultsText] = useState('')
  const [mediaText, setMediaText] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [generationSource, setGenerationSource] = useState<'groq' | 'local' | ''>('')
  const [groqStatus, setGroqStatus] = useState<'checking' | 'connected' | 'missing'>('checking')

  const selectedProject = useMemo(
    () => projects.find((project) => project.id === selectedProjectId),
    [projects, selectedProjectId]
  )

  // Built-in studies (in code) merged with what has been saved from admin, the
  // same way the public site merges them.
  const allStudies = useMemo(() => {
    const saved = new Map(savedStudies.map((study) => [study.slug, study]))
    const rows: { study: CaseStudy; origin: 'built-in' | 'built-in, edited' | 'saved' }[] = builtInStudies.map(
      (study) => {
        const override = saved.get(study.slug)
        return override
          ? { study: { ...study, ...override }, origin: 'built-in, edited' }
          : { study, origin: 'built-in' }
      }
    )
    for (const study of savedStudies) {
      if (!builtInSlugs.has(study.slug)) rows.push({ study, origin: 'saved' })
    }
    return rows
  }, [savedStudies])

  const loadSaved = async () => {
    try {
      const response = await fetch('/api/portfolio-data?key=caseStudies', { cache: 'no-store' })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload?.error || 'Unable to load saved case studies.')
      setSavedStudies(Array.isArray(payload) ? payload : [])
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to load saved case studies.')
    }
  }

  useEffect(() => {
    loadSaved()

    fetch('/api/ai/status', { cache: 'no-store' })
      .then((response) => response.json())
      .then((payload) => setGroqStatus(payload?.configured ? 'connected' : 'missing'))
      .catch(() => setGroqStatus('missing'))
  }, [])

  const setEditor = (study: CaseStudy) => {
    setDraft(study)
    setLists(listsFrom(study))
    setResultsText(resultsToText(study.results || []))
    setMediaText(mediaToText(study.media))
  }

  const generate = async () => {
    if (!selectedProject) {
      setMessage('Choose a project first.')
      return
    }

    setBusy(true)
    setMessage('Generating case study from the current project record…')
    try {
      const { caseStudy, source, warning } = await generateCaseStudy(selectedProject)
      // Keep what only a human can supply (media, deployment status, maturity,
      // publish state) when regenerating an existing study.
      const existing = allStudies.find((row) => row.study.slug === caseStudy.slug)?.study
      setGenerationSource(source)
      setEditor({
        ...caseStudy,
        media: existing?.media,
        deploymentStatus: existing?.deploymentStatus,
        maturity: existing?.maturity,
        draft: existing ? existing.draft : true,
      })
      setMessage(
        source === 'groq'
          ? 'AI draft generated from the saved project data. Check every statement, then save as draft or publish.'
          : warning || 'The AI provider was unavailable. A local draft was generated from your project data.'
      )
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not generate the case study.')
    } finally {
      setBusy(false)
    }
  }

  const buildEditedStudy = (): CaseStudy | null => {
    if (!draft) return null
    const listValues = Object.fromEntries(
      LIST_FIELDS.map(([field]) => [field, linesToArray(lists[field])])
    ) as Record<ListField, string[]>
    return {
      ...draft,
      ...listValues,
      results: textToResults(resultsText),
      media: textToMedia(mediaText),
    }
  }

  const save = async (asDraft: boolean) => {
    const study = buildEditedStudy()
    if (!study) return

    setBusy(true)
    setMessage(asDraft ? 'Saving draft…' : 'Publishing case study…')
    try {
      const saved = { ...study, draft: asDraft }
      const next = await publishCaseStudy(saved)
      setSavedStudies(next)
      setDraft(saved)
      setMessage(
        asDraft
          ? 'Saved as draft. It is hidden from the public site and the sitemap. Use "Preview" to check it.'
          : 'Published. It is now on the public case-study pages and in the sitemap.'
      )
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The case study could not be saved. Your edits are still here.')
    } finally {
      setBusy(false)
    }
  }

  // Removes the admin-saved copy. For a built-in study this reverts it to the version in code.
  const removeSaved = async (slug: string) => {
    const revert = builtInSlugs.has(slug)
    if (!window.confirm(revert ? 'Discard your edits and revert to the built-in version?' : 'Delete this case study?')) return

    setBusy(true)
    setMessage(revert ? 'Reverting…' : 'Removing case study…')
    try {
      const next = savedStudies.filter((item) => item.slug !== slug)
      const response = await fetch('/api/portfolio-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({ key: 'caseStudies', data: next }),
      })

      const payload = await response.json().catch(() => null)
      if (!response.ok || payload?.success !== true) {
        setMessage(payload?.error || 'Could not update the case studies.')
        return
      }

      setSavedStudies(next)
      if (draft?.slug === slug) setDraft(null)
      setMessage(revert ? 'Reverted to the built-in version.' : 'Case study removed.')
    } catch {
      setMessage('Could not update the case studies.')
    } finally {
      setBusy(false)
    }
  }

  const updateDraft = (field: keyof CaseStudy, value: string) => {
    if (!draft) return
    setDraft({ ...draft, [field]: value })
  }

  const autoMaturity = draft ? resolveMaturity({ status: draft.status }) : null

  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-center gap-3">
          <Sparkles className="h-6 w-6 text-primary-400" />
          <h1 className="text-2xl font-bold text-white">Case Studies</h1>
        </div>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-dark-400">
          New projects get an AI-written case study saved as a <strong className="text-dark-200">draft</strong>. Drafts are
          not public until you review and publish them. Edit any case study below, including the built-in ones, to add
          hardware, protocols, decisions, photos and videos. Empty fields are simply hidden on the public page.
        </p>
        <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-dark-700 bg-dark-900/60 px-3 py-2 text-xs">
          <span
            className={`h-2 w-2 rounded-full ${
              groqStatus === 'connected' ? 'bg-green-400' : groqStatus === 'missing' ? 'bg-amber-400' : 'bg-dark-500'
            }`}
          />
          <span className="text-dark-300">
            {groqStatus === 'connected'
              ? 'Groq API key configured (availability checked when generating)'
              : groqStatus === 'missing'
                ? 'Groq API key not detected — local evidence-based fallback is active'
                : 'Checking Groq AI configuration…'}
          </span>
        </div>
      </div>

      <section className="rounded-xl border border-dark-700 bg-dark-800/40 p-5">
        <label className="mb-2 block text-sm font-medium text-dark-300">Generate a draft from a project</label>
        <div className="flex flex-col gap-3 md:flex-row">
          <select
            value={selectedProjectId}
            onChange={(event) => setSelectedProjectId(event.target.value)}
            className="min-h-11 flex-1 rounded-lg border border-dark-700 bg-dark-900 px-3 text-sm text-white outline-none focus:border-primary-500"
          >
            <option value="">Choose a saved project…</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={generate}
            disabled={busy || !selectedProjectId}
            className="btn-primary gap-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Generate Draft
          </button>
        </div>
        {selectedProject && (
          <p className="mt-3 text-xs text-dark-500">
            Source: {selectedProject.title} · {selectedProject.status || 'status not specified'} ·{' '}
            {selectedProject.techStack.length} technologies
          </p>
        )}
        {message && (
          <p className="mt-4 rounded-lg border border-dark-700 bg-dark-900/60 px-4 py-3 text-sm text-dark-300" role="status">
            {message}
          </p>
        )}
      </section>

      {draft && (
        <section className="rounded-xl border border-dark-700 bg-dark-800/40 p-5 sm:p-6">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Editing: {draft.title}{' '}
                <span
                  className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${
                    draft.draft ? 'bg-amber-500/15 text-amber-300' : 'bg-green-500/15 text-green-300'
                  }`}
                >
                  {draft.draft ? 'Draft' : 'Published'}
                </span>
              </h2>
              <p className="mt-1 text-xs text-dark-500">
                Generator:{' '}
                {generationSource === 'groq'
                  ? 'Groq grounded generation — verify every statement'
                  : generationSource === 'local'
                    ? 'Local evidence-based fallback'
                    : 'saved version'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => save(true)} disabled={busy} className="btn-secondary gap-2">
                <EyeOff className="h-4 w-4" /> Save as draft
              </button>
              <button type="button" onClick={() => save(false)} disabled={busy} className="btn-primary gap-2">
                <Save className="h-4 w-4" /> Publish
              </button>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {(
              [
                ['title', 'Title'],
                ['subtitle', 'Subtitle'],
                ['status', 'Status (free text, e.g. "Working Prototype")'],
                ['timeline', 'Timeline'],
                ['role', 'Role'],
                ['projectType', 'Project type'],
                ['organization', 'Organisation / context'],
                ['contribution', 'My contribution'],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="block">
                <span className="mb-2 block text-sm font-medium text-dark-300">{label}</span>
                <input value={String(draft[field] || '')} onChange={(event) => updateDraft(field, event.target.value)} className={INPUT} />
              </label>
            ))}

            <label className="block">
              <span className="mb-2 block text-sm font-medium text-dark-300">Maturity badge</span>
              <select
                value={draft.maturity || ''}
                onChange={(event) =>
                  setDraft({ ...draft, maturity: (event.target.value || undefined) as CaseStudyMaturity | undefined })
                }
                className={INPUT}
              >
                <option value="">
                  Automatic from status{autoMaturity ? ` → ${MATURITY_LABELS[autoMaturity]}` : ' → no badge'}
                </option>
                {MATURITY_ORDER.map((level) => (
                  <option key={level} value={level}>
                    {MATURITY_LABELS[level]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-medium text-dark-300">Current deployment status</span>
              <input
                value={draft.deploymentStatus || ''}
                onChange={(event) => updateDraft('deploymentStatus', event.target.value)}
                placeholder="e.g. Bench prototype; not yet field-deployed"
                className={INPUT}
              />
            </label>
          </div>

          <label className="mt-5 block">
            <span className="mb-2 block text-sm font-medium text-dark-300">Overview</span>
            <textarea value={draft.overview} onChange={(event) => updateDraft('overview', event.target.value)} rows={5} className={`${INPUT} leading-6`} />
          </label>

          <label className="mt-5 block">
            <span className="mb-2 block text-sm font-medium text-dark-300">Problem statement & context</span>
            <textarea value={draft.context || ''} onChange={(event) => updateDraft('context', event.target.value)} rows={4} className={`${INPUT} leading-6`} />
          </label>

          <p className="mt-6 text-xs text-dark-500">
            Lists below take one item per line. Leave a list empty if it is not documented — it will not appear publicly.
          </p>
          <div className="mt-3 grid gap-5 lg:grid-cols-2">
            {LIST_FIELDS.map(([field, label]) => (
              <label key={field}>
                <span className="mb-2 block text-sm font-medium text-dark-300">{label}</span>
                <textarea
                  value={lists[field]}
                  onChange={(event) => setLists({ ...lists, [field]: event.target.value })}
                  rows={6}
                  className={INPUT}
                />
              </label>
            ))}
          </div>

          <label className="mt-5 block">
            <span className="mb-2 block text-sm font-medium text-dark-300">
              Results · value | label | description (use descriptive values unless you have a measured number)
            </span>
            <textarea value={resultsText} onChange={(event) => setResultsText(event.target.value)} rows={5} className={`${INPUT} font-mono text-xs leading-6`} />
          </label>

          <label className="mt-5 block">
            <span className="mb-2 block text-sm font-medium text-dark-300">
              Photos & videos · image|video | https://url | caption
            </span>
            <textarea
              value={mediaText}
              onChange={(event) => setMediaText(event.target.value)}
              rows={4}
              placeholder={'image | https://res.cloudinary.com/.../prototype.jpg | Bench test of the flow sensor\nvideo | https://youtu.be/XXXXXXXXXXX | Dispensing demo'}
              className={`${INPUT} font-mono text-xs leading-6`}
            />
            <span className="mt-1 block text-xs text-dark-500">
              Upload files in the Gallery or Media tab first, then paste their URLs here. YouTube links are embedded.
            </span>
          </label>

          <label className="mt-5 block">
            <span className="mb-2 block text-sm font-medium text-dark-300">Outcome</span>
            <textarea value={draft.outcome || ''} onChange={(event) => updateDraft('outcome', event.target.value)} rows={4} className={`${INPUT} leading-6`} />
          </label>
        </section>
      )}

      <section>
        <h2 className="mb-4 text-lg font-semibold text-white">All case studies</h2>
        <div className="grid gap-4">
          {allStudies.map(({ study, origin }) => {
            const maturity = resolveMaturity(study)
            return (
              <div
                key={study.slug}
                className="flex flex-col gap-4 rounded-xl border border-dark-700 bg-dark-800/40 p-5 md:flex-row md:items-center md:justify-between"
              >
                <div>
                  <p className="font-semibold text-white">
                    {study.title}
                    <span
                      className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${
                        study.draft ? 'bg-amber-500/15 text-amber-300' : 'bg-green-500/15 text-green-300'
                      }`}
                    >
                      {study.draft ? 'Draft' : 'Published'}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-dark-400">
                    {study.status}
                    {maturity ? ` · ${MATURITY_LABELS[maturity]}` : ''} · <span className="text-dark-500">{origin}</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setGenerationSource('')
                      setEditor(study)
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }}
                    className="btn-secondary px-3 py-2 text-sm"
                  >
                    Edit
                  </button>
                  <Link href={'/case-studies/' + study.slug} target="_blank" className="btn-secondary px-3 py-2 text-sm">
                    {study.draft ? <Eye className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" />}
                    {study.draft ? 'Preview' : 'View'}
                  </Link>
                  {origin !== 'built-in' && (
                    <button
                      type="button"
                      onClick={() => removeSaved(study.slug)}
                      disabled={busy}
                      className="inline-flex items-center gap-2 rounded-lg border border-red-800/60 px-3 py-2 text-sm font-medium text-red-300 hover:bg-red-950/30"
                    >
                      {origin === 'built-in, edited' ? <RotateCcw className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                      {origin === 'built-in, edited' ? 'Revert' : 'Delete'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
