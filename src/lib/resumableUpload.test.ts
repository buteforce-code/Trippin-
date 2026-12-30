import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resumableUpload } from './resumableUpload'

interface Options {
  onProgress: () => void
  onSuccess: () => void
  onError: (error: Error) => void
}
const { started, abort } = vi.hoisted(() => ({ started: [] as unknown[], abort: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'token' } }, error: null }) } } }))
vi.mock('tus-js-client', () => ({
  Upload: class {
    constructor(_file: File, options: Options) {
      started.push(options)
    }
    findPreviousUploads = async () => []
    start(): void {}
    abort = abort
  },
}))

const send = () => resumableUpload({ bucket: 'b', objectName: 'o', file: new File(['x'], 'a.jpg'), contentType: 'image/jpeg' })
const begun = async (): Promise<Options> => {
  await vi.waitFor(() => expect(started).toHaveLength(1))
  return started[0] as Options
}

describe('an upload', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    started.length = 0
    abort.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('is given up on once nothing has moved for a while, so that the next one gets its turn', async () => {
    const ended = expect(send()).rejects.toThrow('Network request failed')
    await begun()
    await vi.advanceTimersByTimeAsync(95_000)
    await ended
    expect(abort).toHaveBeenCalledOnce()
  })

  it('may take as long as it likes while it moves', async () => {
    const upload = send()
    const { onProgress, onSuccess } = await begun()
    for (let minute = 0; minute < 10; minute += 1) {
      await vi.advanceTimersByTimeAsync(60_000)
      onProgress()
    }
    onSuccess()
    await expect(upload).resolves.toBeUndefined()
    await vi.advanceTimersByTimeAsync(200_000)
    expect(abort).not.toHaveBeenCalled()
  })
})
