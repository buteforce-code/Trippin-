/**
 * Shows the people on the trip where this phone is, for as long as the app is open on that
 * trip. Browsers stop a page in the background, so there is no sharing with the app closed.
 */
import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { tripRepository } from '../data'
import { errorMessage, isUnreachable } from '../lib/errors'
import { devicePosition } from '../lib/geo'
import { inOrder, setSharedSince, SHARE_KEY, sharedSince } from '../lib/sharing'
import { useAuth } from '../providers/AuthProvider'
import { useTrip } from '../providers/TripProvider'
import { tripKeys } from './queries'

const SEND_EVERY_MS = 60_000
/** A switch that somebody forgot about goes off by itself. */
const SHARE_LIMIT_MS = 24 * 60 * 60 * 1000
const PRECISE: PositionOptions = { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 }
const PERMISSION_DENIED = 1

const BLOCKED = 'Your phone doesn’t let this app see where you are. Allow it in the browser’s settings, then switch this on again.'
const NOT_FOUND = 'Couldn’t find where you are. Trying again every minute.'
const NO_CONNECTION = 'No connection to the server just now. Trying again every minute.'
const STILL_SHOWN = 'Couldn’t reach the server to take you off the map. You disappear from it within 15 minutes.'

export interface LocationSharing {
  isOn: boolean
  /** Why the others may not see what the switch says. */
  problem: string | null
  turnOn: () => void
  turnOff: () => void
}

export function useLocationSharing(): LocationSharing {
  const qc = useQueryClient()
  const { session } = useAuth()
  const { currentTripId: tripId } = useTrip()
  const key = `${SHARE_KEY}.${session?.user.id}.${tripId}`
  const [changed, setChanged] = useState<{ key: string; start: number | null; problem: string | null } | null>(null)
  const { start, problem } = changed?.key === key ? changed : { start: sharedSince(key), problem: null }
  const isOn = start !== null

  const change = useCallback((next: number | null, reason: string | null = null) => {
    setSharedSince(key, next)
    setChanged({ key, start: next, problem: reason })
  }, [key])

  useEffect(() => {
    if (!tripId || !isOn) return
    let isOver = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const refreshMap = () => void qc.invalidateQueries({ queryKey: tripKeys.positions(tripId) })
    const report = (reason: string | null) => {
      if (!isOver) setChanged({ key, start: sharedSince(key), problem: reason })
    }

    const send = async () => {
      const position = await devicePosition(PRECISE).catch((error: { code?: number }) => {
        if (error.code === PERMISSION_DENIED && !isOver) change(null, BLOCKED)
        else report(NOT_FOUND)
      })
      if (!position || isOver) return
      // Asked again when its turn comes: another tab, or signing out, can have switched it off by then.
      await inOrder(async () => {
        if (sharedSince(key)) await tripRepository.sharePosition(tripId, position)
      }).then(
        () => report(null),
        (error: unknown) => report(isUnreachable(error) ? NO_CONNECTION : errorMessage(error)),
      )
      refreshMap()
    }
    const keepSending = async () => {
      if (isOver) return
      const since = sharedSince(key)
      if (!since || Date.now() - since > SHARE_LIMIT_MS) return change(null)
      await send()
      timer = setTimeout(keepSending, SEND_EVERY_MS)
    }
    void keepSending()

    return () => {
      isOver = true
      clearTimeout(timer)
      void inOrder(() => tripRepository.clearPosition(tripId)).then(refreshMap, () =>
        setChanged((now) => (now?.key === key && !now.start ? { ...now, problem: now.problem ?? STILL_SHOWN } : now)),
      )
    }
  }, [tripId, isOn, key, change, qc])

  return { isOn, problem, turnOn: () => change(Date.now()), turnOff: () => change(null) }
}
