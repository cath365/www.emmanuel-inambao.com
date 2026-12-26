'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ExternalLink, FilePlus2, Loader2, Plus, Save, Trash2, Upload, X } from 'lucide-react'
import { useProjects } from '@/lib/projects'
import { uploadAdminFile } from '@/lib/admin-upload'
import {
  PUBLICATION_STATUSES,
  RESEARCH_KINDS,
  isPeerReviewed,
  type PublicationStatus,
  type ResearchItem,
  type ResearchKind,
  type ResearchLink,
} from '@/lib/research'

const INPUT =
  'w-full rounded-lg border border-dark-700 bg-dark-900 px-3 py-2.5 text-sm text-white outline-none focus:border-primary-500'
const LABEL = 'mb-1.5 block text-sm font-medium text-dark-300'

// The editor works on text for list fields; nothing is pre-filled, so every
// author, date, DOI and status is something the admin typed.
interface Draft {
  id: string
  slug: string
  title: string
  abstract: string
  kind: ResearchKind
  status: PublicationStatus
  peerReviewed: boolean
  authorsText: string
  areasText: string
  publicationDate: string
  venue: string
  doi: string
  documentUrl: string
  links: ResearchLink[]
  relatedProjectId: string
  reportNumber: string
  coverImage: string
  keyPointsText: string
  body: string
}

const EMPTY: Draft = {
  id: '',
  slug: '',
  title: '',
  abstract: '',
  kind: 'technical-report',
  status: 'self-published',
  peerReviewed: false,
  authorsText: '',
  areasText: '',
  publicationDate: '',
  venue: '',
  doi: '',
  documentUrl: '',
  links: [],
  relatedProjectId: '',
  reportNumber: '',
  coverImage: '',
  keyPointsText: '',
  body: '',
}

function toDraft(item: ResearchItem): Draft {
  return {
    id: item.id,
    slug: item.slug,
    title: item.title,
    abstract: item.abstract,
    kind: item.kind,
    status: item.status,
    peerReviewed: item.peerReviewed,
    authorsText: item.authors.join('\n'),
    areasText: item.researchAreas.join('\n'),
    publicationDate: item.publicationDate,
    venue: item.venue,
    doi: item.doi,
    documentUrl: item.documentUrl,
    links: item.links,
    relatedProjectId: item.relatedProjectId,
    reportNumber: item.reportNumber || '',
    coverImage: item.coverImage || '',
    keyPointsText: (item.keyPoints || []).join('\n'),
    body: item.body || '',
  }
}

const lines = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean)

const LINK_SUGGESTIONS = ['ResearchGate', 'ORCID', 'IEEE Xplore', 'arXiv', 'Zenodo', 'Google Scholar']

export default function ResearchManager() {
  const { projects } = useProjects()
  const [items, setItems] = useState<ResearchItem[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<'' | 'saving' | 'uploading' | 'deleting'>('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/research', { cache: 'no-store', credentials: 'include' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || `Could not load research (HTTP ${response.status}).`)
      setItems(data.items || [])
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const update = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => (current ? { ...current, [key]: value } : current))

  async function post(body: unknown) {
    const response = await fetch('/api/research', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.error || `Request failed (HTTP ${response.status}).`)
    return data
  }

  async function save(asDraft: boolean) {
    if (!draft) return
    setBusy('saving')
    setError('')
    setNotice('')
    try {
      const data = await post({
        action: 'save',
        item: {
          id: draft.id || undefined,
          slug: draft.slug,
          title: draft.title,
          abstract: draft.abstract,
          kind: draft.kind,
          status: draft.status,
          peerReviewed: draft.peerReviewed,
          authors: lines(draft.authorsText),
          researchAreas: lines(draft.areasText),
          publicationDate: draft.publicationDate,
          venue: draft.venue,
          doi: draft.doi,
          documentUrl: draft.documentUrl,
          links: draft.links,
          relatedProjectId: draft.relatedProjectId,
          reportNumber: draft.reportNumber,
          coverImage: draft.coverImage,
          keyPoints: lines(draft.keyPointsText),
          body: draft.body,
          draft: asDraft,
        },
      })
      setItems(data.items || [])
      setDraft(toDraft(data.item))
      setNotice(asDraft ? 'Saved as a private draft.' : 'Published. It is now visible on /research.')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError))
    } finally {
      setBusy('')
    }
  }

  async function remove(item: ResearchItem) {
    if (!window.confirm(`Delete "${item.title}"? This cannot be undone.`)) return
    setBusy('deleting')
    setError('')
    setNotice('')
    try {
      const data = await post({ action: 'delete', id: item.id })
      setItems(data.items || [])
      if (draft?.id === item.id) setDraft(null)
      setNotice('Deleted.')
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : String(deleteError))
    } finally {
      setBusy('')
    }
  }

  async function uploadPdf(file: File) {
    setBusy('uploading')
    setError('')
    setNotice('')
    const result = await uploadAdminFile(file, 'research')
    setBusy('')
    if (!result.success) {
      setError(result.error)
      return
    }
    update('documentUrl', result.url)
    setNotice('PDF uploaded. Save the entry to keep it.')
  }

  const current = draft ? items.find((item) => item.id === draft.id) : undefined
  const peerReviewAllowed = draft ? draft.status === 'accepted' || draft.status === 'published' : false

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">Research &amp; Publications</h2>
          <p className="mt-1 max-w-2xl text-sm text-dark-400">
            Drafts are stored privately and never appear on the site. Enter only real details: leave
            DOI, venue or date empty if the work does not have one.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/research" target="_blank" className="btn-secondary text-sm">
            <ExternalLink className="h-4 w-4" /> View /research
          </Link>
          <button type="button" onClick={() => { setDraft({ ...EMPTY }); setNotice(''); setError('') }} className="btn-primary text-sm">
            <Plus className="h-4 w-4" /> New entry
          </button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-green-500/40 bg-green-500/10 p-3 text-sm text-green-300">{notice}</p>}

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        {/* List */}
        <div className="space-y-2">
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-dark-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
          ) : items.length === 0 ? (
            <p className="rounded-lg border border-dashed border-dark-700 p-4 text-sm text-dark-400">
              No entries yet. Use “New entry” to add a report, investigation or publication.
            </p>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => { setDraft(toDraft(item)); setNotice(''); setError('') }}
                className={`block w-full rounded-lg border p-3 text-left transition ${
                  draft?.id === item.id ? 'border-primary-500 bg-primary-500/10' : 'border-dark-700 bg-dark-900/40 hover:border-dark-600'
                }`}
              >
                <span className="flex flex-wrap gap-1.5 text-[10px] font-semibold uppercase tracking-wide">
                  <span className={item.draft ? 'text-amber-400' : 'text-green-400'}>{item.draft ? 'Draft' : 'Published'}</span>
                  <span className="text-dark-500">·</span>
                  <span className="text-dark-400">{RESEARCH_KINDS[item.kind]}</span>
                  {isPeerReviewed(item) && <span className="text-green-400">· Peer-reviewed</span>}
                </span>
                <span className="mt-1 block text-sm font-medium text-white">{item.title}</span>
              </button>
            ))
          )}
        </div>

        {/* Editor */}
        {!draft ? (
          <div className="flex min-h-48 flex-col items-center justify-center rounded-lg border border-dashed border-dark-700 p-6 text-center text-sm text-dark-400">
            <FilePlus2 className="mb-2 h-6 w-6" />
            Select an entry to edit, or create a new one.
          </div>
        ) : (
          <div className="space-y-5 rounded-xl border border-dark-700 bg-dark-900/40 p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-white">{draft.id ? 'Edit entry' : 'New entry'}</h3>
              <button type="button" onClick={() => setDraft(null)} className="text-dark-400 hover:text-white" aria-label="Close editor">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className={LABEL} htmlFor="r-title">Title *</label>
              <input id="r-title" className={INPUT} value={draft.title} onChange={(e) => update('title', e.target.value)} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={LABEL} htmlFor="r-kind">Type of work</label>
                <select id="r-kind" className={INPUT} value={draft.kind} onChange={(e) => update('kind', e.target.value as ResearchKind)}>
                  {Object.entries(RESEARCH_KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <div>
                <label className={LABEL} htmlFor="r-status">Publication status</label>
                <select
                  id="r-status"
                  className={INPUT}
                  value={draft.status}
                  onChange={(e) => {
                    const status = e.target.value as PublicationStatus
                    setDraft((d) => d && { ...d, status, peerReviewed: status === 'accepted' || status === 'published' ? d.peerReviewed : false })
                  }}
                >
                  {Object.entries(PUBLICATION_STATUSES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
            </div>

            <label className={`flex items-start gap-3 rounded-lg border border-dark-700 p-3 text-sm ${peerReviewAllowed ? 'text-dark-200' : 'text-dark-500'}`}>
              <input
                type="checkbox"
                className="mt-0.5"
                checked={draft.peerReviewed}
                disabled={!peerReviewAllowed}
                onChange={(e) => update('peerReviewed', e.target.checked)}
              />
              <span>
                This work passed independent peer review.
                <span className="block text-xs text-dark-500">
                  Only available for accepted or published work. Leave unticked for reports, preprints and documentation.
                </span>
              </span>
            </label>

            <div>
              <label className={LABEL} htmlFor="r-abstract">Abstract * (required to publish)</label>
              <textarea id="r-abstract" rows={7} className={INPUT} value={draft.abstract} onChange={(e) => update('abstract', e.target.value)} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={LABEL} htmlFor="r-authors">Authors · one per line, in order *</label>
                <textarea id="r-authors" rows={4} className={INPUT} value={draft.authorsText} onChange={(e) => update('authorsText', e.target.value)} placeholder="Full names exactly as on the work" />
              </div>
              <div>
                <label className={LABEL} htmlFor="r-areas">Research areas · one per line</label>
                <textarea id="r-areas" rows={4} className={INPUT} value={draft.areasText} onChange={(e) => update('areasText', e.target.value)} placeholder="e.g. Embedded systems" />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className={LABEL} htmlFor="r-date">Publication date</label>
                <input id="r-date" className={INPUT} value={draft.publicationDate} onChange={(e) => update('publicationDate', e.target.value)} placeholder="YYYY, YYYY-MM or YYYY-MM-DD" />
              </div>
              <div>
                <label className={LABEL} htmlFor="r-venue">Journal, conference or publisher</label>
                <input id="r-venue" className={INPUT} value={draft.venue} onChange={(e) => update('venue', e.target.value)} />
              </div>
              <div>
                <label className={LABEL} htmlFor="r-doi">DOI (only if assigned)</label>
                <input id="r-doi" className={INPUT} value={draft.doi} onChange={(e) => update('doi', e.target.value)} placeholder="10.xxxx/xxxxx" />
              </div>
            </div>

            <div>
              <label className={LABEL} htmlFor="r-doc">Document (PDF upload or link)</label>
              <div className="flex flex-wrap gap-2">
                <input id="r-doc" className={`${INPUT} flex-1`} value={draft.documentUrl} onChange={(e) => update('documentUrl', e.target.value)} placeholder="https://…" />
                <label className={`btn-secondary cursor-pointer text-sm ${busy ? 'pointer-events-none opacity-50' : ''}`}>
                  {busy === 'uploading' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  Upload PDF
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (file) uploadPdf(file)
                    }}
                  />
                </label>
              </div>
              <p className="mt-1.5 text-xs text-dark-500">
                Uploaded PDFs get a hard-to-guess address, but are not access-controlled: anyone given the link can open
                it, even while the entry is a draft.
              </p>
            </div>

            <div>
              <p className={LABEL}>External links (ResearchGate, ORCID, IEEE Xplore, repositories)</p>
              <div className="space-y-2">
                {draft.links.map((link, index) => (
                  <div key={index} className="flex gap-2">
                    <input
                      className={`${INPUT} w-40`}
                      list="research-link-labels"
                      value={link.label}
                      onChange={(e) => update('links', draft.links.map((l, i) => (i === index ? { ...l, label: e.target.value } : l)))}
                      placeholder="Label"
                      aria-label="Link label"
                    />
                    <input
                      className={`${INPUT} flex-1`}
                      value={link.url}
                      onChange={(e) => update('links', draft.links.map((l, i) => (i === index ? { ...l, url: e.target.value } : l)))}
                      placeholder="https://…"
                      aria-label="Link URL"
                    />
                    <button type="button" onClick={() => update('links', draft.links.filter((_, i) => i !== index))} className="px-2 text-dark-400 hover:text-red-400" aria-label="Remove link">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                <datalist id="research-link-labels">
                  {LINK_SUGGESTIONS.map((label) => <option key={label} value={label} />)}
                </datalist>
                <button type="button" onClick={() => update('links', [...draft.links, { label: '', url: '' }])} className="text-sm font-medium text-primary-400 hover:text-primary-300">
                  + Add link
                </button>
              </div>
            </div>

            <div>
              <label className={LABEL} htmlFor="r-project">Related project (optional)</label>
              <select id="r-project" className={INPUT} value={draft.relatedProjectId} onChange={(e) => update('relatedProjectId', e.target.value)}>
                <option value="">None</option>
                {projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
              </select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={LABEL} htmlFor="r-number">Report number (optional)</label>
                <input id="r-number" className={INPUT} value={draft.reportNumber} onChange={(e) => update('reportNumber', e.target.value)} placeholder="EI-TR-2026-01" />
              </div>
              <div>
                <label className={LABEL} htmlFor="r-cover">Cover image (optional)</label>
                <input id="r-cover" className={INPUT} value={draft.coverImage} onChange={(e) => update('coverImage', e.target.value)} placeholder="https://… or /images/…" />
              </div>
            </div>

            <div>
              <label className={LABEL} htmlFor="r-keypoints">Key points · one per line, up to 8</label>
              <textarea id="r-keypoints" rows={4} className={INPUT} value={draft.keyPointsText} onChange={(e) => update('keyPointsText', e.target.value)} placeholder="One short sentence per line" />
            </div>

            <div>
              <label className={LABEL} htmlFor="r-body">Full report text (optional, shown on the report page)</label>
              <textarea id="r-body" rows={14} className={`${INPUT} font-mono text-xs leading-5`} value={draft.body} onChange={(e) => update('body', e.target.value)}
                placeholder={'## 1. Introduction\nParagraph text…\n\n- bullet point\n\nTable: Caption\n| Column | Column |\n|---|---|\n| cell | cell |\n\n![Figure caption](/images/research/diagram.svg)\n\n> **Note:** a callout box'} />
              <p className="mt-1.5 text-xs text-dark-500">
                Format: <code>## Heading</code>, <code>### Sub-heading</code>, <code>- list</code>, <code>1. list</code>, <code>| tables |</code> with a <code>Table: caption</code> line above,
                {' '}<code>![caption](image link)</code> for numbered figures, <code>&gt; callout</code>, <code>**bold**</code>, <code>*italic*</code>. Figures and tables are numbered automatically.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-dark-700 pt-4">
              <button type="button" disabled={Boolean(busy)} onClick={() => save(true)} className="btn-secondary text-sm disabled:opacity-50">
                <Save className="h-4 w-4" /> {current && !current.draft ? 'Unpublish (save as draft)' : 'Save as draft'}
              </button>
              <button type="button" disabled={Boolean(busy)} onClick={() => save(false)} className="btn-primary text-sm disabled:opacity-50">
                {busy === 'saving' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}
                {current && !current.draft ? 'Save and keep published' : 'Publish'}
              </button>
              {current && (
                <>
                  <Link href={`/research/${current.slug}`} target="_blank" className="text-sm text-dark-400 hover:text-white">
                    {current.draft ? 'Preview draft' : 'View page'}
                  </Link>
                  <button type="button" disabled={Boolean(busy)} onClick={() => remove(current)} className="ml-auto inline-flex items-center gap-1.5 text-sm text-red-400 hover:text-red-300 disabled:opacity-50">
                    <Trash2 className="h-4 w-4" /> Delete
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
