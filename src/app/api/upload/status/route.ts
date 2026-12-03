import { NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth-helpers'
import { cloudinaryConfig } from '@/lib/cloudinary-config'
import { diagnoseAllStorage } from '@/lib/blob-diagnostics'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Admin-only readiness check. Answers "why does my photo upload fail?" without
// reading deployment logs: it reports which stores are configured, never secrets.
export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 })
  }

  let cloudinary = false
  try {
    cloudinary = Boolean(cloudinaryConfig())
  } catch {
    cloudinary = false
  }

  // Report whether storage actually works, not merely whether a variable is
  // set. A deleted or revoked store still leaves a token in the environment,
  // and that is exactly the case the old check reported as "configured".
  const { publicStore, privateStore } = await diagnoseAllStorage()
  const privateBlob = privateStore.ok

  return NextResponse.json(
    {
      images: publicStore.ok ? 'vercel-blob' : cloudinary ? 'cloudinary' : 'none',
      videoAudioDocuments: cloudinary ? 'cloudinary' : 'none',
      portfolioPublishing: publicStore.ok ? 'configured' : publicStore.reason,
      detail: {
        publicBlobStore: publicStore.ok,
        cloudinary,
        privateBlobStore: privateBlob,
        publicStore: {
          ok: publicStore.ok,
          reason: publicStore.reason,
          message: publicStore.message,
        },
        privateStore: {
          ok: privateStore.ok,
          reason: privateStore.reason,
          message: privateStore.message,
        },
      },
      advice: !publicStore.ok
        ? `Portfolio publishing is broken, so profile changes cannot be saved: ${publicStore.message}`
        : !cloudinary
          ? 'Image uploads work. Add Cloudinary credentials to also upload video, audio, CV and documents.'
          : 'All upload types are available.',
      storageProblems: [
        ...(publicStore.ok ? [] : [`Public store: ${publicStore.message}`]),
        ...(privateStore.ok ? [] : [`Private store: ${privateStore.message}`]),
      ],
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
