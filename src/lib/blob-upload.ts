import { put } from '@vercel/blob'
import { publicBlobToken } from '@/lib/blob-json'

// Vercel rejects function request bodies over ~4.5MB. This module only ever
// receives files the client already shrank below that limit (see admin-upload.ts).
export const BLOB_UPLOAD_LIMIT = 4 * 1024 * 1024

const IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
])

const EXTENSION_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
}

function safeExtension(fileName: string): string {
  const match = /\.([a-zA-Z0-9]+)$/.exec(fileName)
  return match ? match[1].toLowerCase() : 'bak'
}

function baseName(fileName: string): string {
  return (
    fileName
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 60) || 'upload'
  )
}

// Mirrors the Cloudinary folder layout in upload-destination.ts.
function blobFolder(type: string, projectId?: string | null): string {
  switch (type) {
    case 'profile':
    case 'cover':
      return 'portfolio/profile'
    case 'cv':
      return 'portfolio/cv'
    case 'project':
      return projectId
        ? `portfolio/projects/${projectId.replace(/[^a-zA-Z0-9_-]/g, '_')}`
        : 'portfolio/projects'
    case 'video':
    case 'testimonial-video':
      return 'portfolio/videos'
    case 'audio':
      return 'portfolio/audio'
    case 'resource':
      return 'portfolio/resources'
    case 'gallery':
    case 'image':
      return 'portfolio/gallery'
    case 'testimonial':
      return 'portfolio/testimonials'
    case 'certification':
      return 'portfolio/certifications'
    case 'experience':
      return 'portfolio/experience'
    case 'service':
      return 'portfolio/services'
    case 'research':
      return 'portfolio/research'
    default:
      return 'portfolio/uploads'
  }
}

export type ImageStoreResult = {
  url: string
  pathname: string
  size: number
  contentType: string
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

/** True when the bytes start with the PDF signature, whatever the name or declared type says. */
export async function isPdfFile(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer())
  return Array.from(head, (byte) => String.fromCharCode(byte)).join('') === '%PDF-'
}

/**
 * Stores a PDF in the public Vercel Blob store. Same contract as
 * storeImageInBlob: null when no store is configured, throws on failure.
 * The caller must have checked the bytes with isPdfFile first.
 */
export async function storePdfInBlob(file: File, type: string): Promise<ImageStoreResult | null> {
  const token = publicBlobToken()
  if (!token) return null
  if (file.size > BLOB_UPLOAD_LIMIT) throw new Error('PDF is too large for direct storage.')
  // A random suffix keeps the address unguessable until the entry is published.
  const pathname = `${blobFolder(type)}/${baseName(file.name)}.pdf`
  try {
    const blob = await put(pathname, file, {
      access: 'public',
      addRandomSuffix: true,
      contentType: 'application/pdf',
      token,
    })
    return { url: blob.url, pathname: blob.pathname, size: file.size, contentType: 'application/pdf' }
  } catch (error) {
    throw new Error(
      `Blob storage is unavailable. Check that the public Blob store is connected to Production. (${errorMessage(error)})`
    )
  }
}

/**
 * Stores an image in the public Vercel Blob store.
 *
 * Returns `null` when the store is not configured (no public token), so callers
 * can fall back to Cloudinary or report a clear configuration error. Throws for
 * a genuine storage failure so the caller can surface the real reason.
 */
export async function storeImageInBlob(
  file: File,
  type: string,
  projectId?: string | null
): Promise<ImageStoreResult | null> {
  const token = publicBlobToken()
  if (!token) return null

  if (file.size === 0) throw new Error('File is empty')
  if (file.size > BLOB_UPLOAD_LIMIT) {
    throw new Error('Image is too large for direct storage. Try a smaller image.')
  }

  const declared = file.type.toLowerCase()
  const extension = safeExtension(file.name)
  const contentType = IMAGE_TYPES.has(declared) ? declared : EXTENSION_TYPES[extension] || ''

  if (!contentType) {
    throw new Error('Unsupported image format. Use JPG, PNG, WebP, GIF, or AVIF.')
  }

  const pathname = `${blobFolder(type, projectId)}/${Date.now()}-${baseName(file.name)}.${extension}`

  try {
    const blob = await put(pathname, file, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType,
      token,
    })
    return { url: blob.url, pathname: blob.pathname, size: file.size, contentType }
  } catch (error) {
    throw new Error(
      `Blob storage is unavailable. Check that the public Blob store is connected to Production. (${errorMessage(error)})`
    )
  }
}
