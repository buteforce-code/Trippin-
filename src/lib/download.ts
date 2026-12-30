import type { MediaItem } from '../data/types'
import { tripRepository } from '../data'

/** Saves the untouched original to the phone. */
export async function saveOriginal(item: MediaItem): Promise<void> {
  // Drive shows a page of its own, and a browser only allows a new tab while the tap still counts.
  const tab = item.originalProvider === 'drive' ? window.open('', '_blank') : null
  if (tab) tab.opener = null // so that the page it ends up on has no hold on this one
  try {
    const url = await tripRepository.getOriginalUrl(item)
    if (tab) {
      tab.location.replace(url)
      return
    }
    // The link comes back as a file to save, so following it does not leave the app.
    const link = document.createElement('a')
    link.href = url
    link.click()
  } catch (err) {
    tab?.close()
    throw err
  }
}
