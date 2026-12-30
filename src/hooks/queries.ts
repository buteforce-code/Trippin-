/** TanStack Query hooks over the active TripRepository.
 *
 * Per-trip hooks are scoped to the current trip from TripProvider, so existing
 * screens keep calling `useTripSnapshot()` etc. with no arguments and stay
 * backward-compatible — they just resolve against `currentTripId`.
 */
import { useMemo, useRef } from 'react'
import { keepPreviousData, notifyManager, useIsMutating, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type {
  Announcement,
  AnnouncementChange,
  CreateInviteInput,
  CreateTripInput,
  Expense,
  FailedTries,
  InviteInfo,
  JoinTripInput,
  LivePosition,
  MediaItem,
  MediaViewSource,
  MemberDetail,
  MemberRole,
  NewExpenseInput,
  NewPaymentInput,
  OnboardingInput,
  Payment,
  PoolWrite,
  PostAnnouncementInput,
  Stop,
  TripDetails,
  TripInvite,
  TripListItem,
  TripSnapshot,
  UpdateExpenseInput,
  UpdatePaymentInput,
  Weather,
} from '../data/types'
import { tripRepository } from '../data'
import { isUnreachable } from '../lib/errors'
import { useTrip } from '../providers/TripProvider'
import { useUI } from '../providers/UIProvider'
import { MY_TRIPS_KEY } from '../providers/tripKeys'
import { useNow } from './useNow'

// ── Query key factories (exported so other agents can target/invalidate them) ──
export const tripKeys = {
  myTrips: MY_TRIPS_KEY,
  snapshot: (tripId: string | null) => ['trip', 'snapshot', tripId] as const,
  members: (tripId: string | null) => ['trip', 'members', tripId] as const,
  announcements: (tripId: string | null) => ['trip', 'announcements', tripId] as const,
  invites: (tripId: string | null) => ['trip', 'invites', tripId] as const,
  invite: (token: string) => ['invite', token] as const,
  positions: (tripId: string | null) => ['trip', 'positions', tripId] as const,
  weather: (places: readonly string[]) => ['weather', places] as const,
}

// ── Multi-trip / membership ────────────────────────────────────────────────

/** Trips the signed-in user belongs to. (Also surfaced via TripProvider.) */
export function useMyTrips() {
  return useQuery<TripListItem[]>({
    queryKey: tripKeys.myTrips,
    queryFn: () => tripRepository.listMyTrips(),
  })
}

/** Screens hear of new data a moment after it is in, and the way into a trip is decided by what they know. */
const screensToKnow = (): Promise<void> => new Promise((done) => notifyManager.schedule(done))

/**
 * Asks for the list of trips again, and waits until the screens have it. Fails when it can't be had,
 * because a trip that is not on the list can't be opened. Both ways onto a trip can be repeated.
 */
async function relistTrips(qc: QueryClient): Promise<void> {
  await qc.invalidateQueries({ queryKey: tripKeys.myTrips }, { throwOnError: true })
  await screensToKnow()
}

const NO_TRIES: FailedTries = { names: [], knownIds: [] }

/** Remembers its failed tries, so that pressing the button again never makes a second trip. */
export function useCreateTrip() {
  const qc = useQueryClient()
  const { trips, isLoadingTrips, tripsError } = useTrip()
  const tries = useRef(NO_TRIES)
  return useMutation<string, Error, CreateTripInput>({
    mutationFn: (input) => {
      const failed = tries.current.names.length > 0 ? tries.current : { ...NO_TRIES, knownIds: trips.map(({ id }) => id) }
      // Without the list there is no telling an older trip of the same name from one of these tries.
      if (!isLoadingTrips && !tripsError) tries.current = { ...failed, names: [...failed.names, input.name] }
      return tripRepository.createTrip(input, failed)
    },
    onSuccess: () => relistTrips(qc),
    // The trip may be there although no answer came.
    onError: () => void qc.invalidateQueries({ queryKey: tripKeys.myTrips }),
  })
}

export function useUpdateTrip() {
  const qc = useQueryClient()
  const tries = useRef<TripDetails[]>([])
  return useMutation<void, Error, { trip: TripListItem; details: TripDetails }>({
    mutationFn: ({ trip, details }) => {
      const known = [trip, ...tries.current]
      tries.current = [...tries.current, details]
      return tripRepository.updateTrip(trip.id, known, details)
    },
    onSettled: (_done, _error, { trip }) =>
      Promise.all([qc.invalidateQueries({ queryKey: tripKeys.myTrips }), qc.invalidateQueries({ queryKey: tripKeys.snapshot(trip.id) })]),
  })
}

export function useDeleteTrip() {
  const qc = useQueryClient()
  return useMutation<void, Error, string>({
    mutationFn: (tripId) => tripRepository.deleteTrip(tripId),
    // Off the list at once, so that nothing asks for a trip that is no longer there.
    onSuccess: (_done, tripId) => qc.setQueryData<TripListItem[]>(tripKeys.myTrips, (old) => old?.filter(({ id }) => id !== tripId)),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: tripKeys.myTrips })
    },
  })
}

export function useJoinTrip() {
  const qc = useQueryClient()
  return useMutation<string, Error, JoinTripInput>({
    mutationFn: (input) => tripRepository.joinTrip(input),
    onSuccess: () => relistTrips(qc),
    onError: () => void qc.invalidateQueries({ queryKey: tripKeys.myTrips }),
  })
}

/** Resolve an invite token for a preview (disabled until a token is present). */
export function useInviteInfo(token: string | null) {
  return useQuery<InviteInfo | null>({
    queryKey: tripKeys.invite(token ?? ''),
    queryFn: () => tripRepository.getInviteInfo(token as string),
    enabled: Boolean(token),
  })
}

// ── Current-trip snapshot + mutations (backward-compatible signatures) ──────

export function useTripSnapshot() {
  const { currentTripId } = useTrip()
  return useQuery<TripSnapshot>({
    queryKey: tripKeys.snapshot(currentTripId),
    queryFn: () => tripRepository.getSnapshot(currentTripId as string),
    enabled: Boolean(currentTripId),
    // The snapshot is the shared source of truth (incl. the gallery), so it must
    // pick up another member's writes. The global config sets a 30s staleTime and
    // disables focus refetch; override here so opening or refocusing a screen
    // (e.g. the Gallery) always pulls the latest media/expenses for THIS trip.
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })
}

const POOL_WRITE_KEY = ['pool-write'] as const

/** One tap on a save button, with the trip it was meant for. */
interface PoolChange<Input> {
  tripId: string
  input: Input
  /** The last try at this got no answer, so it may have gone through. */
  isRetry: boolean
}

interface PoolMutation<Input> {
  mutate: (input: Input, options?: { onSuccess?: () => void; onError?: (error: Error) => void }) => void
  reset: () => void
  isPending: boolean
  error: Error | null
}

/** A write to the money pool. On success the undo it returns is offered on screen. */
function usePoolWrite<Input>(write: (change: PoolChange<Input>) => Promise<PoolWrite>): PoolMutation<Input> {
  const qc = useQueryClient()
  const { currentTripId } = useTrip()
  const { offerUndo } = useUI()
  const refresh = (tripId: string) => qc.invalidateQueries({ queryKey: tripKeys.snapshot(tripId) })
  const { mutate, reset, isPending, error } = useMutation<PoolWrite, Error, PoolChange<Input>>({
    mutationKey: POOL_WRITE_KEY,
    mutationFn: write,
    onSuccess: ({ detail, undo }, { tripId }) =>
      offerUndo({
        tripId,
        detail,
        undo: async () => {
          await undo()
          void refresh(tripId)
        },
      }),
    // A refused write often means the list on screen is out of date, so refresh either way.
    onSettled: (_write, _error, { tripId }) => {
      void refresh(tripId)
    },
  })
  return {
    mutate: (input, options) => mutate({ tripId: currentTripId as string, input, isRetry: isUnreachable(error) }, options),
    reset,
    isPending,
    error,
  }
}

/** Whether any change to the money pool is still on its way. */
export function useIsPoolBusy(): boolean {
  return useIsMutating({ mutationKey: POOL_WRITE_KEY }) > 0
}

export function useAddExpense(): PoolMutation<NewExpenseInput> {
  return usePoolWrite(({ tripId, input }) => tripRepository.addExpense(tripId, input))
}

export function useUpdateExpense(): PoolMutation<UpdateExpenseInput> {
  return usePoolWrite(({ tripId, input, isRetry }) => tripRepository.updateExpense(tripId, input, isRetry))
}

export function useDeleteExpense(): PoolMutation<Expense> {
  return usePoolWrite(({ tripId, input, isRetry }) => tripRepository.deleteExpense(tripId, input, isRetry))
}

export function useRecordPayment(): PoolMutation<NewPaymentInput> {
  return usePoolWrite(({ tripId, input }) => tripRepository.recordPayment(tripId, input))
}

export function useUpdatePayment(): PoolMutation<UpdatePaymentInput> {
  return usePoolWrite(({ tripId, input, isRetry }) => tripRepository.updatePayment(tripId, input, isRetry))
}

export function useDeletePayment(): PoolMutation<Payment> {
  return usePoolWrite(({ tripId, input, isRetry }) => tripRepository.deletePayment(tripId, input, isRetry))
}

/** Deletes a photo or video. Sending new ones lives in uploads.ts. */
export function useDeleteMedia() {
  const qc = useQueryClient()
  return useMutation<void, Error, { tripId: string; item: MediaItem }>({
    mutationFn: ({ item }) => tripRepository.deleteMedia(item),
    // Off the screen at once, so that nobody taps a photo that is no longer there.
    onSuccess: (_done, { tripId, item }) =>
      qc.setQueryData<TripSnapshot>(tripKeys.snapshot(tripId), (old) => old && { ...old, media: old.media.filter((m) => m.id !== item.id) }),
    onSettled: (_done, _error, { tripId }) => {
      void qc.invalidateQueries({ queryKey: tripKeys.snapshot(tripId) })
    },
  })
}

// ── The route ──────────────────────────────────────────────────────────────

/** `seen` is the stop as it was on screen, or null for a new one. */
export function useSaveStop() {
  const qc = useQueryClient()
  const tries = useRef<Stop[]>([])
  return useMutation<void, Error, { tripId: string; seen: Stop | null; stop: Stop }>({
    mutationFn: ({ tripId, seen, stop }) => {
      if (!seen) return tripRepository.addStop(tripId, stop)
      const known = [seen, ...tries.current]
      tries.current = [...tries.current, stop]
      return tripRepository.updateStop(tripId, known, stop)
    },
    // Holds the form open until the list behind it shows the change.
    onSettled: (_done, _error, { tripId }) => qc.invalidateQueries({ queryKey: tripKeys.snapshot(tripId) }),
  })
}

/** Removes a stop and offers to put it back. */
export function useRemoveStop() {
  const qc = useQueryClient()
  const { offerUndo } = useUI()
  return useMutation<(() => Promise<void>) | null, Error, { tripId: string; stop: Stop }>({
    mutationFn: ({ stop }) => tripRepository.removeStop(stop.id),
    onSuccess: (putBack, { tripId, stop }) => {
      if (!putBack) return
      offerUndo({
        tripId,
        detail: `Removed ${stop.name}`,
        undo: async () => {
          await putBack()
          void qc.invalidateQueries({ queryKey: tripKeys.snapshot(tripId) })
        },
      })
    },
    onSettled: (_done, _error, { tripId }) => qc.invalidateQueries({ queryKey: tripKeys.snapshot(tripId) }),
  })
}

const WEATHER_KEPT_MS = 30 * 60 * 1000

/** The weather now, by stop id. Only asked for when a stop has a place on the map. */
export function useLiveWeather(stops: readonly Stop[]) {
  const places = stops.filter(({ lat, lng }) => lat !== null && lng !== null).map(({ id, lat, lng }) => `${id} ${lat} ${lng}`)
  return useQuery<Map<string, Weather>>({
    queryKey: tripKeys.weather(places),
    queryFn: () => tripRepository.liveWeather(),
    enabled: places.length > 0,
    staleTime: WEATHER_KEPT_MS,
    placeholderData: places.length > 0 ? keepPreviousData : undefined,
    retry: false,
  })
}

const POSITIONS_EVERY_MS = 25_000
/** After this long without word from a phone, nobody knows where it is. */
const POSITION_KEPT_MS = 15 * 60 * 1000

/** Who on the trip is sharing where they are. */
export function usePositions(tripId: string | null): LivePosition[] {
  const now = useNow(POSITIONS_EVERY_MS)
  const { data } = useQuery<LivePosition[]>({
    queryKey: tripKeys.positions(tripId),
    queryFn: () => tripRepository.listPositions(tripId as string, new Date(Date.now() - POSITION_KEPT_MS)),
    enabled: Boolean(tripId),
    refetchInterval: POSITIONS_EVERY_MS,
    refetchOnWindowFocus: true,
  })
  // Again here, because without a connection the last answer stays on screen.
  return useMemo(() => (data ?? []).filter(({ updatedAt }) => now - Date.parse(updatedAt) < POSITION_KEPT_MS), [data, now])
}

// ── Members / roles ─────────────────────────────────────────────────────────

export function useMembers(tripId: string | null) {
  return useQuery<MemberDetail[]>({
    queryKey: tripKeys.members(tripId),
    queryFn: () => tripRepository.listMembers(tripId as string),
    enabled: Boolean(tripId),
  })
}

export function useSetMemberRole(tripId: string | null) {
  const qc = useQueryClient()
  return useMutation<void, Error, { memberId: string; role: MemberRole }>({
    mutationFn: ({ memberId, role }) => tripRepository.setMemberRole(memberId, role),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: tripKeys.members(tripId) })
      qc.invalidateQueries({ queryKey: tripKeys.myTrips })
    },
  })
}

export function useRemoveMember(tripId: string | null) {
  const qc = useQueryClient()
  return useMutation<void, Error, { memberId: string }>({
    mutationFn: ({ memberId }) => tripRepository.removeMember(memberId),
    // A refusal can mean that they have paid something this phone has not heard of yet.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: tripKeys.members(tripId) })
      void qc.invalidateQueries({ queryKey: tripKeys.snapshot(tripId) })
    },
  })
}

/** Update the caller's own member onboarding fields (full name / nickname / note). */
export function useUpdateMyOnboarding() {
  const qc = useQueryClient()
  return useMutation<void, Error, OnboardingInput>({
    mutationFn: (input) => tripRepository.updateMyOnboarding(input),
    onSuccess: (_data, { tripId }) => {
      void qc.invalidateQueries({ queryKey: tripKeys.members(tripId) })
      void qc.invalidateQueries({ queryKey: tripKeys.snapshot(tripId) })
      // The trip opens only once the list says that they are done, even when it can't be asked for again.
      qc.setQueryData<TripListItem[]>(tripKeys.myTrips, (old) => old?.map((trip) => (trip.id === tripId ? { ...trip, myOnboardingComplete: true } : trip)))
      void qc.invalidateQueries({ queryKey: tripKeys.myTrips })
      return screensToKnow()
    },
  })
}

// ── Announcements ─────────────────────────────────────────────────────────

export function useAnnouncements(tripId: string | null) {
  return useQuery<Announcement[]>({
    queryKey: tripKeys.announcements(tripId),
    queryFn: () => tripRepository.listAnnouncements(tripId as string),
    enabled: Boolean(tripId),
  })
}

export function usePostAnnouncement(tripId: string | null) {
  const qc = useQueryClient()
  return useMutation<void, Error, PostAnnouncementInput>({
    mutationFn: (input) => tripRepository.postAnnouncement(tripId as string, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: tripKeys.announcements(tripId) }),
  })
}

export function useUpdateAnnouncement(tripId: string | null) {
  const qc = useQueryClient()
  return useMutation<void, Error, { id: string; change: AnnouncementChange }>({
    mutationFn: ({ id, change }) => tripRepository.updateAnnouncement(id, change),
    onSettled: () => qc.invalidateQueries({ queryKey: tripKeys.announcements(tripId) }),
  })
}

export function useDeleteAnnouncement(tripId: string | null) {
  const qc = useQueryClient()
  return useMutation<void, Error, string>({
    mutationFn: (id) => tripRepository.deleteAnnouncement(id),
    onSettled: () => qc.invalidateQueries({ queryKey: tripKeys.announcements(tripId) }),
  })
}

// ── Invites ──────────────────────────────────────────────────────────────

export function useTripInvites(tripId: string | null) {
  return useQuery<TripInvite[]>({
    queryKey: tripKeys.invites(tripId),
    queryFn: () => tripRepository.listInvites(tripId as string),
    enabled: Boolean(tripId),
  })
}

export function useCreateInvite(tripId: string | null) {
  const qc = useQueryClient()
  return useMutation<TripInvite, Error, CreateInviteInput>({
    mutationFn: (input) => tripRepository.createInvite(tripId as string, input),
    onSuccess: (invite) => {
      qc.setQueryData<TripInvite[]>(tripKeys.invites(tripId), (old = []) => [invite, ...old.filter(({ id }) => id !== invite.id)])
      void qc.invalidateQueries({ queryKey: tripKeys.invites(tripId) })
    },
  })
}

export function useSetInviteActive(tripId: string | null) {
  const qc = useQueryClient()
  return useMutation<void, Error, { id: string; active: boolean }>({
    mutationFn: ({ id, active }) => tripRepository.setInviteActive(id, active),
    onSettled: () => qc.invalidateQueries({ queryKey: tripKeys.invites(tripId) }),
  })
}

// ── Media URLs ─────────────────────────────────────────────────────────────

/** Signed links last an hour. Ask for a new one comfortably before that. */
const LINK_KEPT_MS = 50 * 60 * 1000

/** Resolves a signed thumbnail URL for a tile (null → tile shows its gradient). */
export function useThumbUrl(item: MediaItem) {
  return useQuery<string | null>({
    queryKey: ['media', 'thumb', item.id, item.thumbPath],
    queryFn: () => tripRepository.getThumbUrl(item),
    enabled: Boolean(item.thumbPath),
    staleTime: LINK_KEPT_MS,
  })
}

/** Resolves what the full-screen viewer shows for a photo or video. */
export function useViewSource(item: MediaItem) {
  return useQuery<MediaViewSource>({
    queryKey: ['media', 'view', item.id],
    queryFn: () => tripRepository.getViewSource(item),
    staleTime: LINK_KEPT_MS,
  })
}
