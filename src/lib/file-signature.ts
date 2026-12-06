// Checks that a file's bytes match the kind of file its name and declared MIME
// type claim. Browsers set the MIME type from the extension, so a renamed file
// (for example an HTML page called photo.jpg) would otherwise be stored and
// served as an image.

export type FileFamily = 'image' | 'video' | 'audio' | 'pdf' | 'office' | 'archive'

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((byte, index) => bytes[offset + index] === byte)

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  Array.from(bytes.slice(start, end), (byte) => String.fromCharCode(byte)).join('')

/** The family a file's leading bytes belong to, or null when unrecognised. */
export function detectFamily(bytes: Uint8Array): { family: FileFamily; format: string } | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { family: 'image', format: 'jpeg' }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { family: 'image', format: 'png' }
  if (ascii(bytes, 0, 4) === 'GIF8') return { family: 'image', format: 'gif' }
  if (ascii(bytes, 0, 2) === 'BM') return { family: 'image', format: 'bmp' }
  if (startsWith(bytes, [0x49, 0x49, 0x2a, 0x00]) || startsWith(bytes, [0x4d, 0x4d, 0x00, 0x2a])) {
    return { family: 'image', format: 'tiff' }
  }
  if (ascii(bytes, 0, 4) === 'RIFF') {
    const kind = ascii(bytes, 8, 12)
    if (kind === 'WEBP') return { family: 'image', format: 'webp' }
    if (kind === 'WAVE') return { family: 'audio', format: 'wav' }
    if (kind === 'AVI ') return { family: 'video', format: 'avi' }
  }
  // ISO base media (MP4, MOV, M4A, 3GP, HEIC, AVIF): "ftyp" at offset 4, brand after it.
  if (ascii(bytes, 4, 8) === 'ftyp') {
    const brand = ascii(bytes, 8, 12)
    if (/^(avif|avis)$/.test(brand)) return { family: 'image', format: 'avif' }
    if (/^(heic|heix|heim|heis|hevc|hevx|mif1|msf1)$/.test(brand)) return { family: 'image', format: 'heic' }
    if (/^(M4A |M4B )$/.test(brand)) return { family: 'audio', format: 'm4a' }
    return { family: 'video', format: 'mp4' }
  }
  if (startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return { family: 'video', format: 'webm' }
  if (startsWith(bytes, [0x30, 0x26, 0xb2, 0x75])) return { family: 'video', format: 'wmv' }
  if (ascii(bytes, 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
    // MP3 frames and ADTS AAC both start with an 11-bit sync word.
    return { family: 'audio', format: 'mpeg' }
  }
  if (ascii(bytes, 0, 4) === 'OggS') return { family: 'audio', format: 'ogg' }
  if (ascii(bytes, 0, 4) === 'fLaC') return { family: 'audio', format: 'flac' }
  if (ascii(bytes, 0, 5) === '%PDF-') return { family: 'pdf', format: 'pdf' }
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return { family: 'office', format: 'zip' } // also docx/xlsx/pptx/epub
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return { family: 'office', format: 'ole' } // doc/xls/ppt
  if (ascii(bytes, 0, 4) === 'Rar!') return { family: 'archive', format: 'rar' }
  if (startsWith(bytes, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return { family: 'archive', format: '7z' }
  if (startsWith(bytes, [0x1f, 0x8b])) return { family: 'archive', format: 'gzip' }
  return null
}

/** The family a declared MIME type claims, or null for types we cannot check by signature (text, JSON, SVG...). */
export function declaredFamily(mimeType: string): FileFamily | null {
  const type = mimeType.toLowerCase().split(';')[0].trim()
  if (type === 'image/svg+xml') return null
  if (type.startsWith('image/')) return 'image'
  if (type.startsWith('video/')) return 'video'
  if (type.startsWith('audio/')) return type === 'audio/webm' ? 'video' : 'audio'
  if (type === 'application/pdf') return 'pdf'
  if (
    type.includes('officedocument') ||
    type === 'application/msword' ||
    type === 'application/vnd.ms-excel' ||
    type === 'application/vnd.ms-powerpoint' ||
    type === 'application/epub+zip' ||
    type === 'application/zip' ||
    type === 'application/x-zip-compressed'
  ) {
    return 'office'
  }
  if (type === 'application/x-rar-compressed' || type === 'application/x-7z-compressed' || type === 'application/gzip') {
    return 'archive'
  }
  return null
}

const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|gif|bmp|tiff?|heic|heif|avif)$/i
const VIDEO_EXTENSIONS = /\.(mp4|webm|mov|avi|mkv|3gp|wmv)$/i

/** SVG is text that can carry script; only plain drawings are accepted. */
export function isSafeSvg(text: string) {
  return (
    /<svg[\s>]/i.test(text) &&
    !/<script|javascript:|<foreignObject|\son[a-z]+\s*=|<iframe|<embed|<object/i.test(text)
  )
}

export type SignatureCheck = { ok: true } | { ok: false; error: string }

/**
 * Verifies a file's content against its declared type, falling back to the
 * extension when the browser sent no type. Types that have no fixed signature
 * (plain text, CSV, JSON) are not blocked here; the caller's allow-list decides.
 */
export async function checkFileSignature(file: File): Promise<SignatureCheck> {
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer())
  const detected = detectFamily(head)
  const type = file.type.toLowerCase()

  if (type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
    return isSafeSvg(await file.slice(0, 1024 * 1024).text())
      ? { ok: true }
      : { ok: false, error: 'This SVG contains scripts or embedded content and cannot be uploaded.' }
  }

  const expected =
    declaredFamily(type) ??
    (!type && IMAGE_EXTENSIONS.test(file.name) ? 'image' : !type && VIDEO_EXTENSIONS.test(file.name) ? 'video' : null)
  if (!expected) {
    // Text-based types (CSV, JSON, plain text...) have no signature to check.
    return { ok: true }
  }
  if (!detected) {
    return { ok: false, error: `The file content does not match its type (${type || file.name}). It may be renamed or damaged.` }
  }
  // WebM audio/video share a container; MP4/M4A likewise. Treat those as compatible.
  const compatible =
    detected.family === expected ||
    (expected === 'audio' && detected.family === 'video' && ['webm', 'mp4'].includes(detected.format)) ||
    (expected === 'video' && detected.family === 'audio' && detected.format === 'm4a')
  return compatible
    ? { ok: true }
    : { ok: false, error: `The file content is a ${detected.format.toUpperCase()} ${detected.family}, not the ${type || 'type'} its name suggests.` }
}
