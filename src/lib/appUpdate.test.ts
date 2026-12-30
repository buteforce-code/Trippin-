import { MutationObserver, QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keepUpToDate } from './appUpdate'

interface Options {
  onNeedReload: () => void
  onRegisteredSW: (url: string, registration: { update: () => Promise<void> }) => void
}
const { registerSW } = vi.hoisted(() => ({ registerSW: vi.fn() }))
vi.mock('virtual:pwa-register', () => ({ registerSW }))

const reload = vi.fn()
let client: QueryClient
let options: Options

/** Something being saved. Call the result to let it end. */
function save(): (error?: Error) => Promise<void> {
  let end: (error?: Error) => void = () => undefined
  const mutation = new MutationObserver<void>(client, { mutationFn: () => new Promise((resolve, reject) => { end = (error) => (error ? reject(error) : resolve()) }), gcTime: Infinity })
  const done = mutation.mutate().catch(() => undefined)
  return async (error) => {
    end(error)
    await done
  }
}

const wait = () => vi.advanceTimersByTimeAsync(10_000)

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  reload.mockReset()
  registerSW.mockReset()
  client = new QueryClient()
  keepUpToDate(client, reload)
  options = registerSW.mock.calls[0][0]
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('a new version', () => {
  it('takes over at once when nothing is going on', () => {
    options.onNeedReload()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('waits for a save to finish, and then comes once', async () => {
    const finish = save()
    await vi.advanceTimersByTimeAsync(0)
    options.onNeedReload()
    await wait()
    expect(reload).not.toHaveBeenCalled()
    await finish()
    await wait()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('leaves a photo that did not upload where it can be sent again', async () => {
    const finish = save()
    await vi.advanceTimersByTimeAsync(0)
    await finish(new Error('No'))
    options.onNeedReload()
    await wait()
    expect(reload).not.toHaveBeenCalled()
    client.getMutationCache().clear()
    await wait()
    expect(reload).toHaveBeenCalledOnce()
  })

  it.each([
    ['an open sheet or camera', '<div role="dialog"></div>'],
    ['an undo on offer', '<div data-unsaved></div>'],
    ['a half-written announcement', '<textarea></textarea>'],
  ])('does not take away %s', async (_what, html) => {
    document.body.innerHTML = html
    const box = document.querySelector('textarea')
    if (box) box.value = 'Bus at'
    options.onNeedReload()
    await wait()
    expect(reload).not.toHaveBeenCalled()
    document.body.innerHTML = ''
    await wait()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('does not come while photos are being chosen, nor before they have arrived', async () => {
    document.body.innerHTML = '<input type="file">'
    vi.mocked(document.hasFocus).mockReturnValue(false)
    options.onNeedReload()
    await wait()
    vi.mocked(document.hasFocus).mockReturnValue(true)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(reload).not.toHaveBeenCalled()
    save() // the chosen photo starts to upload
    await wait()
    expect(reload).not.toHaveBeenCalled()
  })

  it('is looked for on every return to the app, unless something is going on', async () => {
    const update = vi.fn().mockResolvedValue(undefined)
    options.onRegisteredSW('/sw.js', { update })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(update).toHaveBeenCalledOnce()
    save()
    await vi.advanceTimersByTimeAsync(0)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(update).toHaveBeenCalledOnce()
  })
})
