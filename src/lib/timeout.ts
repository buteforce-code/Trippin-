/** A signal that aborts after `ms`. Older iPhones have no `AbortSignal.timeout`. */
export function giveUpAfter(ms: number): AbortSignal {
  const controller = new AbortController()
  setTimeout(() => controller.abort(new DOMException('The request timed out', 'TimeoutError')), ms)
  return controller.signal
}

const TICK_MS = 5_000

interface StallWatch {
  /** Something moved. */
  alive: () => void
  stop: () => void
}

/**
 * Calls `onStall` once nothing has moved for `ms`. It counts ticks, which stop while the phone
 * has the app asleep, so an upload is not given up the moment someone comes back to it.
 */
export function watchForStall(ms: number, onStall: () => void): StallWatch {
  let quietFor = 0
  const stop = (): void => clearInterval(timer)
  const timer = setInterval(() => {
    quietFor += TICK_MS
    if (quietFor < ms) return
    stop()
    onStall()
  }, TICK_MS)
  return { alive: () => { quietFor = 0 }, stop }
}

/** For extras that must never hold up the real work: `fallback` stands in when the task fails or is still going after `ms`. */
export async function bestEffort<T>(task: Promise<T>, fallback: T, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const tooLate = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms)
  })
  try {
    return await Promise.race([task, tooLate])
  } catch {
    return fallback
  } finally {
    clearTimeout(timer)
  }
}
