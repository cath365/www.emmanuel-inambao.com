import 'server-only'
import { BlobError } from '@vercel/blob'

/**
 * Builds a blob URL from the store token, with no API call.
 *
 * Vercel Blob counts every `list()` against the Hobby plan's 2,000 advanced
 * operations per 30 days. A `list()` used purely to turn a known pathname into
 * a URL buys nothing: the store hostname is derivable from the token itself, so
 * a plain public read of the resulting URL costs a CDN request instead.
 *
 * Token shape is `<vercelId>_<storeId>_<random>_<access>_<...>` (see
 * getStoreIdFromToken in @vercel/blob), where the fourth segment is the store
 * hostname.
 */
export function blobUrlFromToken(pathname: string, token: string, access: 'public' | 'private') {
  const storeId = token.split('_')[3]
  if (!storeId) {
    throw new BlobError('Invalid token: unable to extract store ID')
  }
  return `https://${storeId}.${access}.blob.vercel-storage.com/${pathname}`
}
