import { NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth-helpers'
import { publicBlobToken } from '@/lib/blob-json'
import { cloudinaryConfig } from '@/lib/cloudinary-config'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Admin-only readiness check. Answers "why does my photo upload fail?" without
// reading deployment logs: it reports which stores are configured, never secrets.
export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 })
  }

  let blob = false
  try {
    blob = Boolean(publicBlobToken())
  } catch {
    blob = false
  }

  let cloudinary = false
  try {
    cloudinary = Boolean(cloudinaryConfig())
  } catch {
    cloudinary = false
  }

  const privateBlob = Boolean(process.env.PRIVATE_BLOB_READ_WRITE_TOKEN?.trim())

  return NextResponse.json(
    {
      images: blob ? 'vercel-blob' : cloudinary ? 'cloudinary' : 'none',
      videoAudioDocuments: cloudinary ? 'cloudinary' : 'none',
      portfolioPublishing: blob ? 'configured' : 'missing-token',
      detail: {
        publicBlobStore: blob,
        cloudinary,
        privateBlobStore: privateBlob,
      },
      advice:
        !blob && !cloudinary
          ? 'No media store is configured. Connect a public Vercel Blob store to the project (Settings → Storage) and redeploy.'
          : !cloudinary
            ? 'Image uploads work. Add Cloudinary credentials to also upload video, audio, CV and documents.'
            : 'All upload types are available.',
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
