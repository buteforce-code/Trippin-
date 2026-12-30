/**
 * Storage-agnostic data access. Screens depend only on this interface, so the
 * MockTripRepository can be swapped for a SupabaseTripRepository with zero
 * component changes.
 *
 * Every per-trip read/write takes an explicit `tripId` — the app is multi-trip,
 * and the current trip is supplied by TripProvider.
 */
import type {
  Announcement,
  AnnouncementChange,
  CreateInviteInput,
  CreateTripInput,
  Expense,
  InviteInfo,
  JoinTripInput,
  MediaItem,
  MediaViewSource,
  MemberDetail,
  MemberRole,
  NewExpenseInput,
  NewMediaInput,
  NewPaymentInput,
  OnboardingInput,
  Payment,
  PoolWrite,
  PostAnnouncementInput,
  TripInvite,
  TripListItem,
  TripSnapshot,
  UpdateExpenseInput,
  UpdatePaymentInput,
} from './types'

export interface TripRepository {
  // ── Multi-trip / membership ──────────────────────────────────────────────
  /** Trips the signed-in user is a member of (with that user's role). */
  listMyTrips(): Promise<TripListItem[]>

  /** Create a trip; caller becomes route_head. Returns the new trip id. */
  createTrip(input: CreateTripInput): Promise<string>

  /** Join a trip via an invite token. Returns the joined trip id. */
  joinTrip(input: JoinTripInput): Promise<string>

  /** Resolve an invite token (preview before joining). null = token unknown. */
  getInviteInfo(token: string): Promise<InviteInfo | null>

  // ── Per-trip reads ───────────────────────────────────────────────────────
  /** Full state for one trip (members, expenses, log, stops, media). */
  getSnapshot(tripId: string): Promise<TripSnapshot>

  /** Detailed member roster for a trip (roles, onboarding fields). */
  listMembers(tripId: string): Promise<MemberDetail[]>

  /** Announcements for a trip, pinned first then newest. */
  listAnnouncements(tripId: string): Promise<Announcement[]>

  /** Invites for a trip (route_head only in production). */
  listInvites(tripId: string): Promise<TripInvite[]>

  // ── Per-trip writes ──────────────────────────────────────────────────────
  // Every pool write adds an activity-log line and returns its own undo. Changes and
  // removals take the row as it was on screen, and are refused if it has moved on.
  // `isRetry` says that the last try got no answer, so it may have gone through.
  addExpense(tripId: string, input: NewExpenseInput): Promise<PoolWrite>
  updateExpense(tripId: string, input: UpdateExpenseInput, isRetry: boolean): Promise<PoolWrite>
  deleteExpense(tripId: string, expense: Expense, isRetry: boolean): Promise<PoolWrite>
  recordPayment(tripId: string, input: NewPaymentInput): Promise<PoolWrite>
  updatePayment(tripId: string, input: UpdatePaymentInput, isRetry: boolean): Promise<PoolWrite>
  deletePayment(tripId: string, payment: Payment, isRetry: boolean): Promise<PoolWrite>

  /** Upload one original (untouched) + a generated thumbnail to the shared bucket. */
  uploadMedia(tripId: string, input: NewMediaInput): Promise<void>

  /** Delete a photo or video (whoever uploaded it, or route_head). */
  deleteMedia(item: MediaItem): Promise<void>

  /** Post an announcement (route_head + assistant in production). */
  postAnnouncement(tripId: string, input: PostAnnouncementInput): Promise<void>

  /** Reword, pin or unpin an announcement (its author, or route_head). */
  updateAnnouncement(id: string, change: AnnouncementChange): Promise<void>

  /** Take an announcement down (its author, or route_head). */
  deleteAnnouncement(id: string): Promise<void>

  /** Create an invite token (route_head only in production). */
  createInvite(tripId: string, input: CreateInviteInput): Promise<TripInvite>

  /** Stop a link from letting anyone in, or open it again (route_head only). */
  setInviteActive(id: string, active: boolean): Promise<void>

  /** Change a member's role (route_head only in production). */
  setMemberRole(memberId: string, role: MemberRole): Promise<void>

  /** Take someone off the trip (route_head only). Refused for the last route_head, and for anyone with payments. */
  removeMember(memberId: string): Promise<void>

  /** Update the caller's own member onboarding fields for a trip. */
  updateMyOnboarding(input: OnboardingInput): Promise<void>

  // ── Media URLs ───────────────────────────────────────────────────────────
  /** Signed URL for a tile's thumbnail (null when no stored thumb). */
  getThumbUrl(item: MediaItem): Promise<string | null>

  /** Signed URL for downloading the untouched original. */
  getOriginalUrl(item: MediaItem): Promise<string>

  /** Inline play/view source for the gallery viewer. */
  getViewSource(item: MediaItem): Promise<MediaViewSource>
}
