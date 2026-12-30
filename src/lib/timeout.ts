/** A signal that aborts after `ms`. Older iPhones have no `AbortSignal.timeout`. */
export function giveUpAfter(ms: number): AbortSignal {
  const controller = new AbortController()
  setTimeout(() => controller.abort(new DOMException('The request timed out', 'TimeoutError')), ms)
  return controller.signal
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
