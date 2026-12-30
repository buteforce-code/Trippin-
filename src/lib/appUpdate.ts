/**
 * A new version of the app takes over with a reload. That must never cost anyone a photo on
 * its way, a picture they have just taken or a half-filled form, so it waits for a free moment.
 */
import type { QueryClient } from '@tanstack/react-query'
import { registerSW } from 'virtual:pwa-register'

const CHECK_AGAIN_MS = 3_000

/** Whether a reload would throw something away. Anything that is not saved and not a dialog or a field carries `data-unsaved`. */
function isInUse(client: QueryClient): boolean {
  const isUnsaved = client.getMutationCache().getAll().some(({ state }) => state.status === 'pending' || state.status === 'error')
  const fields = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')]
  // A photo picker or camera app takes the focus away, and hands over what was chosen on return.
  const isChoosing = !document.hasFocus() && fields.some((field) => field.type === 'file')
  return isUnsaved || isChoosing || fields.some((field) => field.value !== '') || document.querySelector('[role="dialog"], [data-unsaved]') !== null
}

function reloadWhenFree(client: QueryClient, reload: () => void): void {
  if (!isInUse(client)) return reload()
  let wasFree = false
  const timer = setInterval(() => {
    const isFree = !isInUse(client)
    // Twice in a row, because chosen photos arrive a moment after the return from the picker.
    if (isFree && wasFree) {
      clearInterval(timer)
      reload()
    }
    wasFree = isFree
  }, CHECK_AGAIN_MS)
}

export function keepUpToDate(client: QueryClient, reload = () => window.location.reload()): void {
  registerSW({
    immediate: true,
    onNeedReload: () => reloadWhenFree(client, reload),
    // A phone can keep the app open for days, so look for a newer version each time it comes back to the screen.
    onRegisteredSW: (_url, registration) => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && !isInUse(client)) void registration?.update().catch(() => undefined)
      })
    },
  })
}
