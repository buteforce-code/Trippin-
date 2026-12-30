/** A signal that aborts after `ms`. Older iPhones have no `AbortSignal.timeout`. */
export function giveUpAfter(ms: number): AbortSignal {
  const controller = new AbortController()
  setTimeout(() => controller.abort(), ms)
  return controller.signal
}
