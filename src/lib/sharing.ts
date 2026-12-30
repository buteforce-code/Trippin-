/** Which trips this phone shows its position to, and the order in which that reaches the server. */

/** Kept on this phone under `trippin.share.<person>.<trip>`. */
export const SHARE_KEY = 'trippin.share'

/** When sharing was switched on, or null. */
export function sharedSince(key: string): number | null {
  return Number(localStorage.getItem(key)) || null
}

export function setSharedSince(key: string, start: number | null): void {
  if (start) localStorage.setItem(key, String(start))
  else localStorage.removeItem(key)
}

let lastWrite: Promise<unknown> = Promise.resolve()

/** One write at a time, so that leaving the map always comes after the last position sent. */
export function inOrder(write: () => Promise<void>): Promise<void> {
  const next = lastWrite.then(write, write)
  lastWrite = next
  return next
}

/** Switches off everything this person shares from this phone, then runs `leave`. */
export async function stopSharing(userId: string, leave: () => Promise<void> = async () => {}): Promise<void> {
  const mine = Object.keys(localStorage).filter((key) => key.startsWith(`${SHARE_KEY}.${userId}.`))
  for (const key of mine) localStorage.removeItem(key)
  return inOrder(leave)
}
