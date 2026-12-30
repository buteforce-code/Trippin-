/**
 * Photos and videos: sending, showing and deleting them. The row in `media` is what
 * puts one in the gallery. Its files are in Supabase Storage, except for originals
 * of 10 MB and more, which go to Google Drive to save space.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'
import { isUnreachable } from '../lib/errors'
import { resolveLocationTag } from '../lib/geo'
import { classifyQuality, detectDevice, fileExtension, generateThumbnail, readDimensions } from '../lib/media'
import { NO_CONNECTION, resumableUpload, STALL_LIMIT_MS } from '../lib/resumableUpload'
import { bestEffort, watchForStall } from '../lib/timeout'
import type { WriteContext } from './poolWrites'
import { removeRow } from './rows'
import type { MediaItem, MediaViewSource, NewMediaInput } from './types'

type Client = SupabaseClient<Database>

const ORIGINALS = 'media-originals'
const THUMBS = 'media-thumbnails'
const DRIVE_FROM_BYTES = 10 * 1024 * 1024
const LINK_LASTS_S = 3600

/** Some phones never finish reading a video, or leave the question about location unanswered. */
const PREVIEW_LIMIT_MS = 15_000
const PLACE_LIMIT_MS = 15_000

// ── Google Drive ───────────────────────────────────────────────────────────

interface DriveReply {
  uploadUrl?: string
  downloadUrl?: string
  viewUrl?: string
  videoUrl?: string
  imageUrl?: string
}

const DRIVE_REFUSED = 'Google Drive, which keeps files of 10 MB and more, isn’t working for this trip right now.'

async function askDrive(client: Client, body: Record<string, unknown>): Promise<DriveReply> {
  const { data, error } = await client.functions.invoke<DriveReply>('drive-media', { body })
  if (isUnreachable(error)) throw error
  if (error || !data) throw new Error(DRIVE_REFUSED)
  return data
}

/** Resolves to the id Drive gave the file. Not with fetch, which cannot say whether an upload is still moving. */
function sendToDrive(uploadUrl: string, file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    const watch = watchForStall(STALL_LIMIT_MS, () => request.abort())
    request.upload.onprogress = watch.alive
    request.onloadend = () => {
      watch.stop()
      const reply: unknown = request.response
      const id = typeof reply === 'object' && reply !== null && 'id' in reply ? reply.id : null
      if (typeof id === 'string') resolve(id)
      else reject(new Error(request.status === 0 ? NO_CONNECTION : DRIVE_REFUSED))
    }
    request.open('PUT', uploadUrl)
    request.responseType = 'json'
    request.setRequestHeader('Content-Type', contentType(file))
    request.send(file)
  })
}

// ── Sending ────────────────────────────────────────────────────────────────

type StoredOriginal = Pick<Database['public']['Tables']['media']['Insert'], 'original_provider' | 'storage_path_original'>

const contentType = (file: File): string => file.type || 'application/octet-stream'

async function sendOriginal(client: Client, folder: string, file: File): Promise<StoredOriginal> {
  const name = `original.${fileExtension(file)}`
  if (file.size >= DRIVE_FROM_BYTES) {
    const fileName = `${folder.replace('/', '__')}__${name}`
    const { uploadUrl } = await askDrive(client, { op: 'create-upload', fileName, contentType: contentType(file), sizeBytes: file.size }).catch((err: unknown) => {
      if (isUnreachable(err)) throw err
      return { uploadUrl: undefined }
    })
    if (uploadUrl) return { original_provider: 'drive', storage_path_original: await sendToDrive(uploadUrl, file) }
    // Without Drive, Supabase still takes files of up to about 50 MB.
  }
  const path = `${folder}/${name}`
  await resumableUpload({ bucket: ORIGINALS, objectName: path, file, contentType: contentType(file) })
  return { original_provider: 'supabase', storage_path_original: path }
}

/** Safe to repeat: the id decides where everything goes, so a second try writes over the first. Only Drive keeps an extra copy. */
export async function uploadMedia(client: Client, ctx: WriteContext, { id, file }: NewMediaInput): Promise<void> {
  const folder = `${ctx.tripId}/${id}`
  const size = await bestEffort(readDimensions(file), { width: 0, height: 0, isVideo: file.type.startsWith('video/') }, PREVIEW_LIMIT_MS)
  const [original, thumb, locationTag] = await Promise.all([
    sendOriginal(client, folder, file),
    bestEffort(generateThumbnail(file, size), null, PREVIEW_LIMIT_MS),
    bestEffort(resolveLocationTag(file), null, PLACE_LIMIT_MS),
  ])

  // A photo without a preview still belongs in the gallery. Its tile shows a colour instead.
  const thumbPath = `${folder}/thumb.jpg`
  const sent = thumb && (await client.storage.from(THUMBS).upload(thumbPath, thumb, { contentType: 'image/jpeg', upsert: true }))

  const { error } = await client.from('media').upsert({
    id,
    trip_id: ctx.tripId,
    ...original,
    storage_path_thumb: sent && !sent.error ? thumbPath : null,
    place: locationTag ?? 'Trip',
    location_tag: locationTag,
    uploader_user_id: ctx.userId,
    device: detectDevice(),
    quality_label: classifyQuality(size.width, size.height),
    is_video: size.isVideo,
    ratio: size.width && size.height ? `${size.width}/${size.height}` : '1/1',
    width: size.width || null,
    height: size.height || null,
    bytes: file.size,
  })
  if (error) throw error
}

// ── Deleting ───────────────────────────────────────────────────────────────

/** The row goes first: leftover files bother nobody, but a tile whose photo is gone does. */
export async function deleteMedia(client: Client, item: MediaItem): Promise<void> {
  await removeRow(client, 'media', item.id, 'Only the person who added this, or the Route Head, can delete it.')
  await Promise.allSettled([
    item.thumbPath && client.storage.from(THUMBS).remove([item.thumbPath]),
    item.originalProvider === 'supabase' && item.originalPath && client.storage.from(ORIGINALS).remove([item.originalPath]),
  ])
}

const BATCH = 100

/** Empties the gallery of a trip that is about to go, because afterwards nobody may touch its files. Can be repeated. */
export async function deleteTripMedia(client: Client, tripId: string): Promise<void> {
  const { data, error } = await client
    .from('media')
    .select('id, original_provider, storage_path_original, storage_path_thumb')
    .eq('trip_id', tripId)
    .limit(BATCH)
  if (error) throw error
  if (data.length === 0) return

  const originals = data.map((row) => (row.original_provider === 'supabase' ? row.storage_path_original : null))
  await removeFiles(client, ORIGINALS, originals)
  await removeFiles(client, THUMBS, data.map((row) => row.storage_path_thumb))
  const rows = await client.from('media').delete().in('id', data.map(({ id }) => id)).select('id')
  if (rows.error) throw rows.error
  if (rows.data.length === 0) throw new Error('The photos of this trip could not be deleted.')
  await deleteTripMedia(client, tripId)
}

async function removeFiles(client: Client, bucket: string, paths: readonly (string | null)[]): Promise<void> {
  const stored = paths.filter((path) => path !== null)
  if (stored.length === 0) return
  const { error } = await client.storage.from(bucket).remove(stored)
  if (error) throw error
}

// ── Showing ────────────────────────────────────────────────────────────────

const NO_ORIGINAL = 'The original of this one was never stored.'

async function link(client: Client, bucket: string, path: string, options?: { download: boolean }): Promise<string> {
  const { data, error } = await client.storage.from(bucket).createSignedUrl(path, LINK_LASTS_S, options)
  if (error) throw error
  return data.signedUrl
}

export async function thumbUrl(client: Client, item: MediaItem): Promise<string | null> {
  return item.thumbPath ? link(client, THUMBS, item.thumbPath) : null
}

/** A link that saves the untouched original. */
export async function originalUrl(client: Client, item: MediaItem): Promise<string> {
  if (!item.originalPath) throw new Error(NO_ORIGINAL)
  if (item.originalProvider === 'supabase') return link(client, ORIGINALS, item.originalPath, { download: true })

  const { downloadUrl, viewUrl } = await askDrive(client, { op: 'get-view', fileId: item.originalPath })
  const url = downloadUrl ?? viewUrl
  if (!url) throw new Error(DRIVE_REFUSED)
  return url
}

/** How to show the original on screen. Drive plays videos in its own embedded player. */
export async function viewSource(client: Client, item: MediaItem): Promise<MediaViewSource> {
  if (!item.originalPath) throw new Error(NO_ORIGINAL)
  if (item.originalProvider === 'supabase') {
    return { kind: item.isVideo ? 'video' : 'image', url: await link(client, ORIGINALS, item.originalPath) }
  }
  const { videoUrl, imageUrl } = await askDrive(client, { op: 'get-view', fileId: item.originalPath })
  const url = item.isVideo ? videoUrl : imageUrl
  if (!url) throw new Error(DRIVE_REFUSED)
  return { kind: item.isVideo ? 'iframe' : 'image', url }
}
