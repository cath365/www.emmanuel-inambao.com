'use client'

/* eslint-disable @next/next/no-img-element -- admin previews of freshly uploaded files */
import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Film, ImagePlus, Loader2, Star, Trash2 } from 'lucide-react'
import { uploadAdminFile } from '@/lib/admin-upload'
import type { ProjectMedia } from '@/lib/project-catalog'

interface ProjectMediaEditorProps {
  projectId: string
  projectTitle: string
  media: ProjectMedia[]
  coverImage: string
  onChange: (media: ProjectMedia[], coverImage: string) => void
}

const MEDIA_TYPES: { value: NonNullable<ProjectMedia['type']>; label: string }[] = [
  { value: 'photo', label: 'Photo' },
  { value: 'screenshot', label: 'Screenshot' },
  { value: 'diagram', label: 'Diagram' },
  { value: 'video', label: 'Video' },
]

const inputClass =
  'w-full rounded-lg border border-dark-700 bg-dark-900 px-3 py-2 text-sm text-white placeholder-dark-500 focus:border-primary-500 focus:outline-none'

function isVideoFile(file: File) {
  return file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name)
}

const PLACEHOLDER_COVER = '/images/projects/default.jpg'

export function isVideoMedia(item: ProjectMedia) {
  return item.type === 'video'
}

/**
 * Photos and videos shown as evidence on the project page. The first non-video
 * item is the cover; the rest appear in the "Project evidence" gallery.
 */
export default function ProjectMediaEditor({
  projectId,
  projectTitle,
  media,
  coverImage,
  onChange,
}: ProjectMediaEditorProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const update = (next: ProjectMedia[], cover = coverImage) => onChange(next, cover)

  const setItem = (index: number, patch: Partial<ProjectMedia>) =>
    update(media.map((item, i) => (i === index ? { ...item, ...patch } : item)))

  const move = (index: number, offset: -1 | 1) => {
    const target = index + offset
    if (target < 0 || target >= media.length) return
    const next = [...media]
    ;[next[index], next[target]] = [next[target], next[index]]
    update(next)
  }

  const remove = (index: number) => {
    const removed = media[index]
    const next = media.filter((_, i) => i !== index)
    // Removing the cover photo also clears the cover so the page never shows a deleted file.
    update(next, removed.src === coverImage ? '' : coverImage)
  }

  const makeCover = (index: number) => {
    const item = media[index]
    if (isVideoMedia(item)) return
    update([item, ...media.filter((_, i) => i !== index)], item.src)
  }

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setError(null)
    const list = Array.from(files)
    const added: ProjectMedia[] = []
    const failures: string[] = []

    for (let position = 0; position < list.length; position += 1) {
      const file = list[position]
      setProgress(`Uploading ${position + 1} of ${list.length}: ${file.name}`)
      try {
        const result = await uploadAdminFile(file, 'project', projectId)
        if (result.success) {
          const video = isVideoFile(file)
          added.push({
            src: result.url,
            alt: `${projectTitle} ${video ? 'demonstration video' : 'photo'}`,
            caption: '',
            type: video ? 'video' : 'photo',
            fit: 'cover',
          })
        } else {
          failures.push(`${file.name}: ${result.error}`)
        }
      } catch {
        failures.push(`${file.name}: upload failed`)
      }
    }

    setProgress(null)
    if (inputRef.current) inputRef.current.value = ''
    if (failures.length) setError(failures.join('\n'))
    if (added.length === 0) return

    const next = [...media, ...added]
    // A project with no cover takes the first uploaded photo.
    const firstPhoto = added.find(item => !isVideoMedia(item))
    if ((!coverImage || coverImage === PLACEHOLDER_COVER) && firstPhoto) {
      update([firstPhoto, ...next.filter(item => item !== firstPhoto)], firstPhoto.src)
    } else {
      update(next)
    }
  }

  return (
    <div className="rounded-xl border border-dark-700 bg-dark-900/40 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-white">Photos &amp; videos</h3>
          <p className="mt-1 max-w-xl text-xs leading-5 text-dark-400">
            Shown on the project page as evidence. Upload several at once. Photos are resized automatically; videos up
            to 100&nbsp;MB (MP4, WebM or MOV). The starred photo is the cover. Write a caption saying what the file shows
            and when it was captured.
          </p>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={progress !== null}
          className="btn-secondary flex shrink-0 items-center gap-2 text-sm disabled:opacity-60"
        >
          {progress ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
          Add photos or videos
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v"
          className="hidden"
          onChange={event => handleFiles(event.target.files)}
        />
      </div>

      {progress && <p className="mt-3 text-xs text-primary-300" role="status">{progress}</p>}
      {error && (
        <p className="mt-3 whitespace-pre-line rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300" role="alert">
          {error}
        </p>
      )}

      {media.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-dark-700 p-6 text-center text-sm text-dark-500">
          No photos or videos yet.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {media.map((item, index) => {
            const video = isVideoMedia(item)
            const isCover = !video && item.src === coverImage
            return (
              <li key={`${item.src}-${index}`} className="flex flex-col gap-3 rounded-lg border border-dark-700 bg-dark-900 p-3 md:flex-row">
                <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-md bg-dark-950 md:w-48">
                  {video ? (
                    <video src={item.src} className="h-full w-full object-cover" muted preload="metadata" controls />
                  ) : (
                    <img
                      src={item.src}
                      alt={item.alt}
                      className={`h-full w-full ${item.fit === 'contain' ? 'object-contain' : 'object-cover'}`}
                    />
                  )}
                  {isCover && (
                    <span className="absolute left-1 top-1 flex items-center gap-1 rounded bg-accent-500/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      <Star className="h-3 w-3" /> Cover
                    </span>
                  )}
                  {video && (
                    <span className="absolute left-1 top-1 flex items-center gap-1 rounded bg-purple-500/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      <Film className="h-3 w-3" /> Video
                    </span>
                  )}
                </div>

                <div className="grid flex-1 gap-2">
                  <input
                    className={inputClass}
                    value={item.caption || ''}
                    onChange={event => setItem(index, { caption: event.target.value })}
                    placeholder="Caption, e.g. Prototype dispensing 500 ml during bench test, Lusaka, May 2025"
                    aria-label="Caption"
                  />
                  <input
                    className={inputClass}
                    value={item.alt}
                    onChange={event => setItem(index, { alt: event.target.value })}
                    placeholder="Description for screen readers"
                    aria-label="Description for screen readers"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      className={`${inputClass} w-auto`}
                      value={item.type || 'photo'}
                      onChange={event => setItem(index, { type: event.target.value as ProjectMedia['type'] })}
                      aria-label="Media type"
                    >
                      {MEDIA_TYPES.map(option => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    {!video && (
                      <select
                        className={`${inputClass} w-auto`}
                        value={item.fit || 'cover'}
                        onChange={event => setItem(index, { fit: event.target.value as ProjectMedia['fit'] })}
                        aria-label="Image fit"
                      >
                        <option value="cover">Fill frame</option>
                        <option value="contain">Show whole image</option>
                      </select>
                    )}
                    <div className="ml-auto flex items-center gap-1">
                      {!video && !isCover && (
                        <button
                          type="button"
                          onClick={() => makeCover(index)}
                          className="rounded p-2 text-dark-400 hover:bg-dark-700 hover:text-accent-400"
                          title="Use as cover"
                        >
                          <Star className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => move(index, -1)}
                        disabled={index === 0}
                        className="rounded p-2 text-dark-400 hover:bg-dark-700 hover:text-white disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(index, 1)}
                        disabled={index === media.length - 1}
                        className="rounded p-2 text-dark-400 hover:bg-dark-700 hover:text-white disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(index)}
                        className="rounded p-2 text-dark-400 hover:bg-dark-700 hover:text-red-400"
                        title="Remove from project"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
