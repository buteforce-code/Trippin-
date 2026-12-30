import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { tripKeys } from './queries'

const SNAPSHOTS = ['trip', 'snapshot']

/** What a change in each table puts out of date. Each key stands for that list in every trip. */
const OUT_OF_DATE: Record<string, (readonly string[])[]> = {
  contributions: [SNAPSHOTS],
  expenses: [SNAPSHOTS],
  activity_log: [SNAPSHOTS],
  media: [SNAPSHOTS],
  members: [SNAPSHOTS, ['trip', 'members'], tripKeys.myTrips],
  trips: [SNAPSHOTS, tripKeys.myTrips],
  announcements: [['trip', 'announcements']],
  trip_invites: [['trip', 'invites']],
}

/** Live updates: what one phone changes shows up on the others without a reload. */
export function useTripRealtime(): void {
  const qc = useQueryClient()

  useEffect(() => {
    const channel = Object.entries(OUT_OF_DATE).reduce(
      (listening, [table, lists]) =>
        listening.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
          // 'all' also refreshes what is not on screen, so it is up to date on return.
          for (const queryKey of lists) void qc.invalidateQueries({ queryKey, refetchType: 'all' })
        }),
      supabase.channel('trip-changes'),
    )
    channel.subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [qc])
}
