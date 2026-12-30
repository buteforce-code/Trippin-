import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Database } from '../lib/database.types'
import { deleteMedia, originalUrl, uploadMedia } from './mediaFiles'
import type { MediaItem } from './types'

const { resumableUpload, readDimensions, generateThumbnail } = vi.hoisted(() => ({
  resumableUpload: vi.fn(),
  readDimensions: vi.fn(),
  generateThumbnail: vi.fn(),
}))
vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../lib/resumableUpload', () => ({ resumableUpload, STALL_LIMIT_MS: 90_000, NO_CONNECTION: 'Network request failed' }))
vi.mock('../lib/geo', () => ({ resolveLocationTag: () => Promise.resolve('Kollam') }))
vi.mock('../lib/media', async (original) => ({ ...(await original<object>()), readDimensions, generateThumbnail }))

interface Reply {
  data: unknown
  error: unknown
}

/** A stand-in client. `rows` are the photos in the database, `refuses` stands for row-level security. */
function backend({ rows = [] as string[], refuses = false, drive = { data: null, error: new Error('no') } as Reply } = {}) {
  const removed: string[] = []
  const saved: Record<string, unknown>[] = []
  const answer = (data: unknown): Reply => ({ data, error: null })
  const table = {
    upsert: (row: Record<string, unknown>) => {
      saved.push(row)
      return Promise.resolve(answer(null))
    },
    delete: () => ({ eq: (_c: string, id: string) => ({ select: () => Promise.resolve(answer(refuses || !rows.includes(id) ? [] : [{ id }])) }) }),
    select: () => ({ eq: (_c: string, id: string) => ({ maybeSingle: () => Promise.resolve(answer(rows.includes(id) ? { id } : null)) }) }),
  }
  const client = {
    from: () => table,
    functions: { invoke: () => Promise.resolve(drive) },
    storage: {
      from: (bucket: string) => ({
        upload: () => Promise.resolve(answer({})),
        remove: (paths: string[]) => {
          removed.push(...paths.map((path) => `${bucket}/${path}`))
          return Promise.resolve(answer([]))
        },
        createSignedUrl: () => Promise.resolve({ data: null, error: new Error('Object not found') }),
      }),
    },
  }
  return { client: client as unknown as SupabaseClient<Database>, removed, saved }
}

/** Google Drive's end of an upload. Answers with `reply`, or goes quiet without one. */
class DriveRequest {
  static reply: { status: number; response: unknown } | null = null
  upload: { onprogress?: () => void } = {}
  status = 0
  response: unknown = null
  onloadend = (): void => undefined
  open(): void {}
  setRequestHeader(): void {}
  send(): void {
    if (!DriveRequest.reply) return
    Object.assign(this, DriveRequest.reply)
    this.onloadend()
  }
  abort(): void {
    this.onloadend()
  }
}

const CTX = { tripId: 't1', userId: 'u1', actorName: 'Asha', members: [] }
const photo = (bytes = 10) => {
  const file = new File(['x'], 'beach.JPG', { type: 'image/jpeg' })
  Object.defineProperty(file, 'size', { value: bytes })
  return file
}
const ITEM = { id: 'm1', originalProvider: 'supabase', originalPath: 't1/m1/original.jpg', thumbPath: 't1/m1/thumb.jpg' } as MediaItem

describe('sending a photo', () => {
  beforeEach(() => {
    resumableUpload.mockReset().mockResolvedValue(undefined)
    readDimensions.mockReset().mockResolvedValue({ width: 4000, height: 3000, isVideo: false })
    generateThumbnail.mockReset().mockResolvedValue(new Blob(['t']))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('uses the same row and the same file name for every try', async () => {
    const { client, saved } = backend()
    await uploadMedia(client, CTX, { id: 'm1', file: photo() })
    await uploadMedia(client, CTX, { id: 'm1', file: photo() })
    expect(saved.map((row) => [row.id, row.storage_path_original])).toEqual([
      ['m1', 't1/m1/original.jpg'],
      ['m1', 't1/m1/original.jpg'],
    ])
    expect(saved[0]).toMatchObject({ uploader_user_id: 'u1', location_tag: 'Kollam', storage_path_thumb: 't1/m1/thumb.jpg', quality_label: '4K' })
  })

  it('puts nothing in the gallery when the file did not arrive', async () => {
    resumableUpload.mockRejectedValue(new Error('Network request failed'))
    const { client, saved } = backend()
    await expect(uploadMedia(client, CTX, { id: 'm1', file: photo() })).rejects.toThrow('Network request failed')
    expect(saved).toEqual([])
  })

  it('does not wait forever for a preview that never comes', async () => {
    vi.useFakeTimers()
    generateThumbnail.mockReturnValue(new Promise(() => {}))
    const { client, saved } = backend()
    const upload = uploadMedia(client, CTX, { id: 'm1', file: photo() })
    await vi.advanceTimersByTimeAsync(20_000)
    await upload
    expect(saved[0]).toMatchObject({ id: 'm1', storage_path_thumb: null })
  })

  it('sends a large file to Supabase when Google Drive refuses it', async () => {
    const { client, saved } = backend()
    await uploadMedia(client, CTX, { id: 'm1', file: photo(20 * 1024 * 1024) })
    expect(resumableUpload).toHaveBeenCalledOnce()
    expect(saved[0]).toMatchObject({ original_provider: 'supabase' })
  })

  it('keeps a large file on Google Drive when that takes it', async () => {
    vi.stubGlobal('XMLHttpRequest', DriveRequest)
    DriveRequest.reply = { status: 200, response: { id: 'drive-1' } }
    const { client, saved } = backend({ drive: { data: { uploadUrl: 'https://drive.example.test' }, error: null } })
    await uploadMedia(client, CTX, { id: 'm1', file: photo(20 * 1024 * 1024) })
    expect(resumableUpload).not.toHaveBeenCalled()
    expect(saved[0]).toMatchObject({ original_provider: 'drive', storage_path_original: 'drive-1' })
  })

  it('gives up on Google Drive once nothing moves any more', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('XMLHttpRequest', DriveRequest)
    DriveRequest.reply = null
    const { client, saved } = backend({ drive: { data: { uploadUrl: 'https://drive.example.test' }, error: null } })
    const upload = expect(uploadMedia(client, CTX, { id: 'm1', file: photo(20 * 1024 * 1024) })).rejects.toThrow('Network request failed')
    await vi.advanceTimersByTimeAsync(95_000)
    await upload
    expect(saved).toEqual([])
  })

  it('does not fall back while there is no connection at all', async () => {
    const { client } = backend({ drive: { data: null, error: new TypeError('Failed to fetch') } })
    await expect(uploadMedia(client, CTX, { id: 'm1', file: photo(20 * 1024 * 1024) })).rejects.toThrow('Failed to fetch')
    expect(resumableUpload).not.toHaveBeenCalled()
  })
})

describe('deleting a photo', () => {
  it('removes the row and both files', async () => {
    const { client, removed } = backend({ rows: ['m1'] })
    await deleteMedia(client, ITEM)
    expect(removed).toEqual(['media-thumbnails/t1/m1/thumb.jpg', 'media-originals/t1/m1/original.jpg'])
  })

  it('leaves the files alone and says why when it is not allowed', async () => {
    const { client, removed } = backend({ rows: ['m1'], refuses: true })
    await expect(deleteMedia(client, ITEM)).rejects.toThrow(/only the person who added this/i)
    expect(removed).toEqual([])
  })

  it('counts one that is already gone as deleted', async () => {
    await expect(deleteMedia(backend().client, ITEM)).resolves.toBeUndefined()
  })

  it('never hands a Google Drive id to Supabase storage', async () => {
    const { client, removed } = backend({ rows: ['m1'] })
    await deleteMedia(client, { ...ITEM, originalProvider: 'drive', originalPath: 'drive-file-id' })
    expect(removed).toEqual(['media-thumbnails/t1/m1/thumb.jpg'])
  })
})

describe('links', () => {
  it('fail with a reason instead of coming back empty', async () => {
    await expect(originalUrl(backend().client, ITEM)).rejects.toThrow('Object not found')
    await expect(originalUrl(backend().client, { ...ITEM, originalPath: null })).rejects.toThrow(/never stored/)
  })
})
