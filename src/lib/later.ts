/** Every part of the app that is not needed for its first screen. */
const parts: (() => Promise<unknown>)[] = []

/** Marks `load` as such a part, so that the app starts without it. */
export function later<T>(load: () => Promise<T>): () => Promise<T> {
  parts.push(load)
  return load
}

/**
 * Fetches those parts soon after the start, opened or not. A newer version deletes the files of
 * this one, and a page with something unsaved stays in use after that.
 */
export function fetchEverything(): void {
  for (const load of parts) void load().catch(() => undefined)
}
