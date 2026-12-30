/** Domain types shared across the app and both repository implementations. */

export type CategoryKey = 'stay' | 'food' | 'travel' | 'activities' | 'misc'
export type LogKind = 'expense' | 'edit' | 'payment'
export type StopState = 'done' | 'current' | 'up'
export type ThemeName = 'lagoon' | 'sunset' | 'palm'
export type Device = 'iPhone' | 'Android'
export type QualityLabel = '4K' | 'HQ'

/** The current user's permission level inside a single trip. */
export type MemberRole = 'route_head' | 'assistant' | 'member'

/** What the people who run a trip can change about it. */
export interface TripDetails {
  name: string
  perHeadAmount: number
  /** YYYY-MM-DD, or null while nobody has set it. */
  startDate: string | null
  endDate: string | null
}

/** A trip the signed-in user belongs to, plus that user's role in it. */
export interface TripListItem extends TripDetails {
  id: string
  /** The signed-in user's role for this trip. */
  myRole: MemberRole
  /** Whether the signed-in user has finished onboarding (set a nickname) for this trip. */
  myOnboardingComplete: boolean
}

/** Detailed member row (multi-trip / roster / onboarding aware). */
export interface MemberDetail {
  id: string
  userId: string | null
  name: string
  initials: string
  color: string
  role: MemberRole
  isOrganizer: boolean
  fullName: string | null
  nickname: string | null
  priorContributionNote: string | null
  sortOrder: number
  email: string | null
}

export interface Announcement {
  id: string
  authorName: string
  /** Written by the signed-in user. */
  isMine: boolean
  body: string
  pinned: boolean
  createdAt: string
}

export interface TripInvite {
  id: string
  token: string
  role: MemberRole
  expiresAt: string | null
  maxUses: number | null
  uses: number
  active: boolean
  createdAt: string
}

/** Result of resolving an invite token (before joining). */
export interface InviteInfo {
  tripId: string
  tripName: string
  inviteRole: MemberRole
  valid: boolean
}

export interface CreateTripInput extends TripDetails {
  fullName?: string
  nickname?: string
}

/** Tries to create a trip that failed, or whose answer never arrived. */
export interface FailedTries {
  /** What the trip was called each time. */
  names: readonly string[]
  /** The trips that were there before the first one. */
  knownIds: readonly string[]
}

export interface JoinTripInput {
  token: string
  fullName?: string
  nickname?: string
}

/** The fields a member may edit on their OWN member row. */
export interface OnboardingInput {
  tripId: string
  fullName?: string | null
  nickname?: string | null
  priorContributionNote?: string | null
}

export interface PostAnnouncementInput {
  /** Chosen by the composer for these exact words, so that posting them again after a lost answer cannot post twice. */
  id: string
  body: string
  pinned: boolean
}

/** What can still be changed about an announcement once it is posted. */
export type AnnouncementChange = Partial<Pick<Announcement, 'body' | 'pinned'>>

export interface CreateInviteInput {
  /** Chosen before asking, so that asking again after a lost answer gets the same link. */
  id: string
  role?: MemberRole
  maxUses?: number | null
  expiresAt?: string | null
}

export interface Member {
  id: string
  name: string
  initials: string
  color: string
  /** Total paid into the pool: the sum of this member's payments. */
  paid: number
  /** Number of payments made. */
  splits: number
  organizer?: boolean
  /** True for the signed-in user's own row. */
  isYou: boolean
}

/** One payment a member made into the pool. */
export interface Payment {
  id: string
  memberId: string
  amount: number
  /** Who wrote it down. Empty when that person has left the trip. */
  recordedBy: string
  /** Their account, so that a removed payment can be put back exactly as it was. */
  recordedById: string | null
  createdAt: string
}

/** What a write to the pool did, in words, and the way back. */
export interface PoolWrite {
  detail: string
  undo: () => Promise<void>
}

export interface Expense {
  id: string
  title: string
  cat: CategoryKey
  payer: string
  date: string
  amount: number
  /** The day the money was spent (YYYY-MM-DD). null for legacy rows → fall back to createdAt. */
  spentOn: string | null
  /** Account of whoever added it, so that a removed expense can be put back exactly as it was. */
  createdById: string | null
  /** ISO timestamp used to sort newest-first. */
  createdAt: string
}

export interface LogEntry {
  who: string
  kind: LogKind
  detail: string
  time: string
}

/** Short texts, ready to show: "🌧️", "22°", "Rain". */
export interface Weather {
  icon: string
  temp: string
  cond: string
}

export interface Stop extends Weather {
  /** Chosen by the form for a new stop, so that saving again after a lost answer cannot add it twice. */
  id: string
  name: string
  dates: string
  nights: number | null
  note: string
  state: StopState
  lat: number | null
  lng: number | null
}

export interface Position {
  lat: number
  lng: number
}

/** Where someone on the trip was when their phone last said so. */
export interface LivePosition extends Position {
  userId: string
  updatedAt: string
}

export interface MediaItem {
  id: string
  place: string
  quality: QualityLabel
  device: Device
  isVideo: boolean
  ratio: string
  /** Gradient stops used as a thumbnail placeholder when no real thumb exists. */
  c1: string
  c2: string
  /** Storage object paths (null for seed placeholders). */
  thumbPath: string | null
  /** For supabase: the Storage object path. For drive: the Google Drive file id. */
  originalPath: string | null
  /** Where the original lives: Supabase Storage (<10MB) or Google Drive (>=10MB). */
  originalProvider: 'supabase' | 'drive'
  /** Display name of the member who uploaded this (null = unknown/seed). */
  uploaderName: string | null
  /** Uploaded by the signed-in user. */
  isMine: boolean
  /** Reverse-geocoded place ("Kochi") used for auto location filters (null = none). */
  locationTag: string | null
}

export interface NewMediaInput {
  /** Chosen on this phone, so that sending a file again cannot add it twice. */
  id: string
  file: File
}

/** How to render a media original inline in the gallery viewer. */
export interface MediaViewSource {
  /** `image`/`video` use a signed URL; `iframe` embeds Drive's player (large video). */
  kind: 'image' | 'video' | 'iframe'
  url: string
}

export interface TripSnapshot {
  tripName: string
  perHeadFee: number
  members: Member[]
  /** Every payment into the pool, newest first. */
  payments: Payment[]
  expenses: Expense[]
  log: LogEntry[]
  stops: Stop[]
  media: MediaItem[]
}

/**
 * New rows carry an id chosen by the sheet that creates them, so pressing save
 * again after a dropped connection finds the same row instead of adding a second.
 */
export interface NewPaymentInput {
  id: string
  memberId: string
  amount: number
  /** What they still owed before this payment. Anything above it is logged as extra. */
  owed: number
}

export interface UpdatePaymentInput {
  /** The payment as it was before the correction. */
  payment: Payment
  amount: number
}

/** What someone fills in about an expense. */
export interface ExpenseInput {
  amount: number
  title: string
  cat: CategoryKey
  /** Name of whoever paid the shop. The cost comes out of the pool either way. */
  payer: string
  /** Day the money was spent (YYYY-MM-DD). */
  spentOn: string
}

export interface NewExpenseInput extends ExpenseInput {
  id: string
}

export interface UpdateExpenseInput extends ExpenseInput {
  /** The expense as it was before the edit. */
  expense: Expense
}
