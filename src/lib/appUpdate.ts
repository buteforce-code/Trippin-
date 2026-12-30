/**
 * A new version of the app takes over with a reload. That must never cost anyone a photo on
 * its way, a picture they have just taken or a half-filled form, so it waits for a free moment.
 */
import type { QueryClient } from '@tanstack/react-query'
import { registerSW } from 'virtual:pwa-register'
import { fetchEverything } from './later'

const CHECK_AGAIN_MS = 3_000

/** Whether a reload would throw something away. Anything that is not saved and not a dialog or a field carries `data-unsaved`. */
function isInUse(client: QueryClient): boolean {
  const isUnsaved = client.getMutationCache().getAll().some(({ state }) => state.status === 'pending' || state.status === 'error')
  const fields = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')]
  return isUnsaved || fields.some((field) => field.value !== '') || document.querySelector('[role="dialog"], [data-unsaved]') !== null
}

/** Whether a photo picker or the phone's camera is open. What was chosen can arrive long after it closes. */
function followPickers(): () => boolean {
  let isChoosing = false
  const turn = (to: boolean) => ({ target }: Event) => {
    if (target instanceof HTMLInputElement && target.type === 'file') isChoosing = to
  }
  document.addEventListener('click', turn(true), true)
  document.addEventListener('change', turn(false), true)
  document.addEventListener('cancel', turn(false), true)
  return () => isChoosing
}

function reloadWhenFree(isBusy: () => boolean, reload: () => void): void {
  if (!isBusy()) return reload()
  let wasFree = false
  const timer = setInterval(() => {
    const isFree = !isBusy()
    // Twice in a row, so as not to come between two steps, such as a payment and its undo.
    if (isFree && wasFree) {
      clearInterval(timer)
      reload()
    }
    wasFree = isFree
  }, CHECK_AGAIN_MS)
}

export function keepUpToDate(client: QueryClient, reload = () => window.location.reload()): void {
  const isChoosing = followPickers()
  const isBusy = () => isChoosing() || isInUse(client)
  registerSW({
    immediate: true,
    onNeedReload: () => reloadWhenFree(isBusy, reload),
    onRegisteredSW: (_url, registration) => {
      void navigator.serviceWorker.ready.then(fetchEverything)
      // A phone can keep the app open for days, so look for a newer version each time it comes back to the screen.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && !isBusy()) void registration?.update().catch(() => undefined)
      })
    },
  })
}
