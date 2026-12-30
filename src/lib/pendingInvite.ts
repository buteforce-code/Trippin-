/**
 * Google always sends people back to the front page. This holds on to the invite link
 * they opened, for this tab only, so that joining the trip can carry on from there.
 */
const STORAGE_KEY = 'trippin.pendingInvite'
const INVITE_PATH = /^\/join\/[\w-]+$/

/** Storage throws in some private and locked-down browsers. Joining then takes a second tap on the link. */
function attempt<T>(action: () => T): T | null {
  try {
    return action()
  } catch {
    return null
  }
}

export function isInvitePath(path: string): boolean {
  return INVITE_PATH.test(path)
}

/** Keeps `path` if it is an invite link. Anything else leaves an invite kept earlier in place. */
export function rememberInvite(path: string): void {
  if (isInvitePath(path)) attempt(() => sessionStorage.setItem(STORAGE_KEY, path))
}

export function pendingInvite(): string | null {
  const path = attempt(() => sessionStorage.getItem(STORAGE_KEY))
  return path && isInvitePath(path) ? path : null
}

export function forgetInvite(): void {
  attempt(() => sessionStorage.removeItem(STORAGE_KEY))
}
