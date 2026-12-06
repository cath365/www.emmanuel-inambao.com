import { NextRequest, NextResponse } from 'next/server'
import { cloudinary } from '@/lib/cloudinary-client'
import { publicBlobToken } from '@/lib/blob-json'
import { isPdfFile, storeImageInBlob, storePdfInBlob } from '@/lib/blob-upload'
import { checkFileSignature } from '@/lib/file-signature'
import { diagnoseStorage } from '@/lib/blob-diagnostics'

function configureCloudinary(): boolean {
  const cloudinaryUrl = process.env.CLOUDINARY_URL?.trim()

  if (cloudinaryUrl) {
    try {
      const parsed = new URL(cloudinaryUrl)
      const cloudName = parsed.hostname
      const apiKey = decodeURIComponent(parsed.username)
      const apiSecret = decodeURIComponent(parsed.password)

      if (!cloudName || !apiKey || !apiSecret) return false

      cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        secure: true,
      })
      return true
    } catch (error) {
      console.error('Invalid CLOUDINARY_URL configuration:', error)
      return false
    }
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim()
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim()
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim()

  if (!cloudName || !apiKey || !apiSecret) return false

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  })
  return true
}
import { isAuthenticated } from '@/lib/auth-helpers'
import { uploadDestination } from '@/lib/upload-destination'

// Simple rate limiting for uploads
const uploadAttempts = new Map<string, { count: number; resetTime: number }>()
const MAX_UPLOADS_PER_MINUTE = 10

function getClientIP(request: NextRequest): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0] ||
    request.headers.get('x-real-ip') ||
    'unknown'
  )
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now()
  const record = uploadAttempts.get(ip)

  if (!record || now > record.resetTime) {
    uploadAttempts.set(ip, { count: 1, resetTime: now + 60000 })
    return true
  }

  if (record.count >= MAX_UPLOADS_PER_MINUTE) {
    return false
  }

  record.count++
  return true
}

export async function POST(request: NextRequest) {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 })
    }

    // Check rate limiting
    const ip = getClientIP(request)
    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        { error: 'Too many uploads. Please wait a minute.' },
        { status: 429 }
      )
    }

    // Cloudinary is preferred when configured: it has no per-operation quota and
    // handles every file type. Vercel Blob is used only when Cloudinary is not set
    // up (the Blob free tier was exhausted and suspended by normal use).
    const cloudinaryReady = configureCloudinary()
    const blobReady = Boolean(publicBlobToken())
    const useBlob = blobReady && !cloudinaryReady

    if (!cloudinaryReady && !blobReady) {
      console.error(
        'No upload storage configured: set a public Blob store or Cloudinary credentials.'
      )
      return NextResponse.json(
        {
          error:
            'Image storage is not configured. Connect a public Vercel Blob store (or set Cloudinary credentials), then redeploy.',
        },
        { status: 503 }
      )
    }

    let formData: FormData
    try {
      formData = await request.formData()
    } catch (error) {
      console.error('FormData parse error:', error)
      return NextResponse.json({ error: 'Invalid form data' }, { status: 400 })
    }

    const file = formData.get('file') as File | null
    const type = formData.get('type') as string // 'profile', 'project', or 'cv'
    const projectId = formData.get('projectId') as string | null

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // Check file size (basic check before processing)
    if (file.size === 0) {
      return NextResponse.json({ error: 'File is empty' }, { status: 400 })
    }

    // The declared type comes from the file name, so check the bytes too.
    const signature = await checkFileSignature(file)
    if (!signature.ok) {
      return NextResponse.json({ error: signature.error }, { status: 400 })
    }

    // Validate file type based on upload type
    const imageTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/gif',
      'image/svg+xml',
      'image/bmp',
      'image/tiff',
      'image/heic',
      'image/heif',
      'image/avif',
    ]
    const videoTypes = [
      'video/mp4',
      'video/webm',
      'video/quicktime',
      'video/x-msvideo',
      'video/x-matroska',
      'video/3gpp',
      'video/x-ms-wmv',
    ]
    const audioTypes = [
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/ogg',
      'audio/webm',
      'audio/x-m4a',
      'audio/aac',
      'audio/flac',
    ]
    const documentTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/zip',
      'application/x-zip-compressed',
      'application/x-rar-compressed',
      'application/x-7z-compressed',
      'application/gzip',
      'application/json',
      'text/plain',
      'text/csv',
      'text/html',
      'text/css',
      'text/javascript',
      'application/javascript',
      'application/xml',
      'application/epub+zip',
      'application/x-photoshop',
      'application/postscript',
      'application/illustrator',
    ]

    const isCV = type === 'cv'
    const isVideo = type === 'video' || type === 'testimonial-video' || type === 'testimonials'
    const isAudio = type === 'audio'
    const isResource = type === 'resource'
    const isGallery = type === 'gallery'

    // Research documents: PDF only, checked by content rather than name, stored
    // in Cloudinary, or in the public Blob store when Cloudinary is not configured.
    if (type === 'research') {
      if (!(await isPdfFile(file))) {
        return NextResponse.json({ error: 'Research documents must be PDF files.' }, { status: 400 })
      }
      if (useBlob) {
        try {
          const stored = await storePdfInBlob(file, type)
          if (stored) {
            return NextResponse.json({
              success: true,
              url: stored.url,
              publicId: stored.pathname,
              fileName: file.name,
              storage: 'blob',
            })
          }
        } catch (blobError) {
          console.error('Blob PDF upload failed:', blobError instanceof Error ? blobError.message : blobError)
          if (!cloudinaryReady) {
            const diagnosis = await diagnoseStorage('public')
            return NextResponse.json(
              { error: diagnosis.ok ? 'The PDF could not be stored. Please try again.' : diagnosis.message },
              { status: 503 }
            )
          }
        }
      }
    }

    let validTypes: string[]
    if (type === 'research') {
      validTypes = ['application/pdf']
    } else if (isCV) {
      validTypes = [...documentTypes, ...imageTypes]
    } else if (isVideo) {
      validTypes = [...videoTypes, ...imageTypes] // Allow images for thumbnails too
    } else if (isAudio) {
      validTypes = audioTypes
    } else if (isResource) {
      // Resources can be ANY file type
      validTypes = [...documentTypes, ...imageTypes, ...videoTypes, ...audioTypes]
    } else if (isGallery) {
      validTypes = [...imageTypes, ...videoTypes]
    } else {
      // Default: images and videos
      validTypes = [...imageTypes, ...videoTypes]
    }

    // Also check by file extension as fallback (browsers sometimes report wrong MIME)
    const fileName = file.name.toLowerCase()
    const imageExtensions = [
      '.jpg',
      '.jpeg',
      '.png',
      '.webp',
      '.gif',
      '.svg',
      '.bmp',
      '.tiff',
      '.heic',
      '.heif',
      '.avif',
    ]
    const videoExtensions = ['.mp4', '.webm', '.mov', '.avi', '.mkv', '.3gp', '.wmv']
    const hasImageExt = imageExtensions.some((ext) => fileName.endsWith(ext))
    const hasVideoExt = videoExtensions.some((ext) => fileName.endsWith(ext))
    // Research PDFs were already verified by content above.
    const fileTypeValid =
      type === 'research' || validTypes.includes(file.type) || hasImageExt || hasVideoExt

    if (!fileTypeValid) {
      if (isCV) {
        return NextResponse.json(
          { error: 'Invalid file type. Use PDF, DOC, DOCX, or image files' },
          { status: 400 }
        )
      }
      if (isVideo) {
        return NextResponse.json(
          { error: 'Invalid video type. Use MP4, WebM, MOV, or AVI' },
          { status: 400 }
        )
      }
      if (isAudio) {
        return NextResponse.json(
          { error: 'Invalid audio type. Use MP3, WAV, OGG, or M4A' },
          { status: 400 }
        )
      }
      if (isResource) {
        // For resources, allow the upload anyway - let Cloudinary handle it
        console.log('Resource upload - allowing file type:', file.type)
      } else {
        return NextResponse.json(
          {
            error: `Unsupported file type${file.type ? ` (${file.type})` : ''}. For photos use JPG, PNG, WebP, GIF or AVIF.`,
          },
          { status: 400 }
        )
      }
    }

    // Validate file size (max 100MB for videos, 50MB for resources, 10MB for audio/CV, 5MB for images)
    let maxSize: number
    if (isVideo) {
      maxSize = 100 * 1024 * 1024 // 100MB for videos
    } else if (isResource) {
      maxSize = 50 * 1024 * 1024 // 50MB for resources
    } else if (isCV || isAudio) {
      maxSize = 10 * 1024 * 1024 // 10MB for CV and audio
    } else {
      maxSize = 10 * 1024 * 1024 // 10MB for images (increased from 5MB)
    }

    if (file.size > maxSize) {
      const maxSizeStr = isVideo ? '100MB' : isResource ? '50MB' : isCV || isAudio ? '10MB' : '10MB'
      return NextResponse.json(
        { error: `File too large. Maximum size is ${maxSizeStr}` },
        { status: 400 }
      )
    }

    // Preferred path: the public Blob store the CMS already publishes to.
    // Images only, because Cloudinary handles video/audio/document processing.
    if (useBlob && imageTypes.includes(file.type)) {
      try {
        const stored = await storeImageInBlob(file, type, projectId)
        if (stored) {
          return NextResponse.json({
            success: true,
            url: stored.url,
            publicId: stored.pathname,
            fileName: file.name,
            storage: 'blob',
          })
        }
      } catch (blobError) {
        const message = blobError instanceof Error ? blobError.message : String(blobError)
        console.error('Blob upload failed:', message)

        // A token can be present yet unusable (deleted store, wrong store,
        // revoked key). Ask the store itself so the admin sees the real reason
        // instead of a generic failure.
        const diagnosis = await diagnoseStorage('public')
        if (!diagnosis.ok && !cloudinaryReady) {
          return NextResponse.json(
            { error: diagnosis.message, reason: diagnosis.reason, tokenHint: diagnosis.tokenHint },
            { status: 503 }
          )
        }
        // Otherwise fall through to Cloudinary.
      }
    }

    if (!cloudinaryReady) {
      return NextResponse.json(
        {
          error:
            'Cloudinary is not configured, so only images can be uploaded. Add Cloudinary credentials to enable video, audio and document uploads.',
        },
        { status: 503 }
      )
    }

    // Convert file to base64 for Cloudinary upload
    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)
    const base64 = buffer.toString('base64')
    const dataURI = `data:${file.type};base64,${base64}`

    const { folder, publicId } = uploadDestination(type, file.name, projectId)

    // Determine resource type based on file
    const isPDF = file.type === 'application/pdf'
    const isDocument =
      file.type.includes('document') ||
      file.type.includes('msword') ||
      file.type.includes('spreadsheet') ||
      file.type.includes('presentation') ||
      file.type.includes('zip') ||
      file.type.includes('rar') ||
      file.type.includes('7z') ||
      file.type.includes('gzip')
    const isVideoFile = videoTypes.includes(file.type)
    const isAudioFile = audioTypes.includes(file.type)
    const isText =
      file.type.startsWith('text/') ||
      file.type === 'application/json' ||
      file.type === 'application/xml' ||
      file.type === 'application/javascript'
    const isUnknown =
      !imageTypes.includes(file.type) &&
      !videoTypes.includes(file.type) &&
      !audioTypes.includes(file.type) &&
      !documentTypes.includes(file.type)

    let resourceType: 'image' | 'video' | 'raw' | 'auto' = 'image'
    if (isPDF || isDocument || isText || isUnknown) {
      resourceType = 'raw' // Use raw for documents and unknown types
    } else if (isVideoFile) {
      resourceType = 'video'
    } else if (isAudioFile) {
      resourceType = 'video' // Cloudinary uses 'video' resource_type for audio files
    }

    // Upload to Cloudinary
    const uploadOptions: Record<string, unknown> = {
      folder,
      public_id: publicId,
      overwrite: true,
      resource_type: resourceType,
    }

    // Only apply image transformations for images
    if (resourceType === 'image') {
      uploadOptions.transformation = [
        // 2000px keeps the 1400px-wide banner sharp; smaller images are untouched.
        { width: 2000, height: 2000, crop: 'limit' },
        { quality: 'auto:good' },
        { fetch_format: 'auto' },
      ]
    }

    try {
      const uploadResult = await cloudinary.uploader.upload(dataURI, uploadOptions)

      return NextResponse.json({
        success: true,
        url: uploadResult.secure_url,
        publicId: uploadResult.public_id,
        fileName: file.name,
      })
    } catch (cloudinaryError: unknown) {
      console.error('Cloudinary upload error:', cloudinaryError)

      // Extract detailed error message from Cloudinary
      let errorMessage = 'Unknown Cloudinary error'
      if (cloudinaryError instanceof Error) {
        errorMessage = cloudinaryError.message
      } else if (typeof cloudinaryError === 'object' && cloudinaryError !== null) {
        const err = cloudinaryError as { message?: string; error?: { message?: string } }
        errorMessage = err.message || err.error?.message || JSON.stringify(cloudinaryError)
      }

      return NextResponse.json(
        { error: `Upload to cloud storage failed: ${errorMessage}` },
        { status: 500 }
      )
    }
  } catch (error) {
    console.error('Upload error:', error)
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    return NextResponse.json({ error: `Failed to upload file: ${errorMessage}` }, { status: 500 })
  }
}
