/**
 * Supabase-backed TripRepository. Reads per-trip snapshots from the database;
 * writes to the money pool live in poolWrites.ts, photos and videos in mediaFiles.ts,
 * stops and live positions in route.ts, whole trips in trip.ts.
 *
 * The app is multi-trip: every read/write is scoped by an explicit `tripId`
 * supplied by TripProvider. A small per-trip write cache (names, for the log) is
 * populated on each getSnapshot.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'
import type {
  Announcement,
  AnnouncementChange,
  CategoryKey,
  CreateInviteInput,
  CreateTripInput,
  Expense,
  FailedTries,
  InviteInfo,
  JoinTripInput,
  LivePosition,
  MediaItem,
  MediaViewSource,
  Member,
  MemberDetail,
  MemberRole,
  NewExpenseInput,
  NewMediaInput,
  NewPaymentInput,
  OnboardingInput,
  Payment,
  PoolWrite,
  Position,
  PostAnnouncementInput,
  Stop,
  TripDetails,
  TripInvite,
  TripListItem,
  TripSnapshot,
  UpdateExpenseInput,
  UpdatePaymentInput,
  Weather,
} from './types'
import type { TripRepository } from './repository'
import * as media from './mediaFiles'
import * as pool from './poolWrites'
import * as route from './route'
import * as trip from './trip'
import { changeRow, removeRow } from './rows'
import { formatRelativeTime } from '../lib/time'

type DB = Database
type MemberRow = DB['public']['Tables']['members']['Row']
type PaymentRow = DB['public']['Tables']['contributions']['Row']

function mapMember(m: MemberRow, payments: readonly PaymentRow[], userId: string | null): Member {
  const own = payments.filter((p) => p.member_id === m.id)
  return {
    id: m.id,
    name: m.name,
    initials: m.initials,
    color: m.avatar_color,
    paid: own.reduce((sum, p) => sum + p.amount, 0),
    splits: own.length,
    organizer: m.is_organizer,
    isYou: userId !== null && m.user_id === userId,
  }
}

function mapInvite(i: DB['public']['Tables']['trip_invites']['Row']): TripInvite {
  return {
    id: i.id,
    token: i.token,
    role: i.role,
    expiresAt: i.expires_at,
    maxUses: i.max_uses,
    uses: i.uses,
    active: i.active,
    createdAt: i.created_at,
  }
}

function mapMemberDetail(m: MemberRow): MemberDetail {
  return {
    id: m.id,
    userId: m.user_id,
    name: m.name,
    initials: m.initials,
    color: m.avatar_color,
    role: m.role,
    isOrganizer: m.is_organizer,
    fullName: m.full_name,
    nickname: m.nickname,
    priorContributionNote: m.prior_contribution_note,
    sortOrder: m.sort_order,
    email: m.email,
  }
}

export class SupabaseTripRepository implements TripRepository {
  /** Per-trip write context, keyed by tripId, refreshed on each getSnapshot. */
  private ctxByTrip = new Map<string, pool.WriteContext>()
  private readonly client: SupabaseClient<DB>

  constructor(client: SupabaseClient<DB>) {
    this.client = client
  }

  /** From the stored session, so an outage surfaces as an error instead of looking like "signed out". */
  private async currentUserId(): Promise<string | null> {
    const { data, error } = await this.client.auth.getSession()
    if (error) throw error
    return data.session?.user.id ?? null
  }

  private ctx(tripId: string): pool.WriteContext {
    const ctx = this.ctxByTrip.get(tripId)
    if (!ctx) throw new Error('Trip context missing — load the trip snapshot first.')
    return ctx
  }

  private async signedInUserId(): Promise<string> {
    const userId = await this.currentUserId()
    if (!userId) throw new Error('You are signed out. Sign in again first.')
    return userId
  }

  /** Who is writing, and the name the others know them by. Asks for it while the trip itself has not loaded. */
  private async author(tripId: string): Promise<{ userId: string; name: string }> {
    const ctx = this.ctxByTrip.get(tripId)
    const userId = ctx?.userId ?? (await this.signedInUserId())
    if (ctx) return { userId, name: ctx.actorName }
    const { data, error } = await this.client.from('members').select('name').eq('trip_id', tripId).eq('user_id', userId).maybeSingle()
    if (error) throw error
    return { userId, name: data?.name ?? 'Route Head' }
  }

  // ── Multi-trip / membership ──────────────────────────────────────────────

  async listMyTrips(): Promise<TripListItem[]> {
    const userId = await this.currentUserId()
    if (!userId) return []

    // Membership rows tell us which trips we belong to + our role + onboarding state.
    const { data: memberRows, error: memErr } = await this.client
      .from('members')
      .select('trip_id, role, nickname')
      .eq('user_id', userId)
      .retry(false) // the query on top of this tries again already
    if (memErr) throw memErr

    const rows = memberRows ?? []
    if (rows.length === 0) return []

    const tripIds = rows.map((r) => r.trip_id)
    const { data: trips, error: tripErr } = await this.client
      .from('trips')
      .select('id, name, per_head_amount, start_date, end_date')
      .in('id', tripIds)
      .order('created_at', { ascending: true })
    if (tripErr) throw tripErr

    const memberByTrip = new Map(rows.map((r) => [r.trip_id, r]))
    return (trips ?? []).map((t) => {
      const m = memberByTrip.get(t.id)
      return {
        id: t.id,
        ...trip.mapTrip(t),
        myRole: (m?.role ?? 'member') as MemberRole,
        myOnboardingComplete: Boolean(m?.nickname && m.nickname.trim()),
      }
    })
  }

  async createTrip(input: CreateTripInput, failed: FailedTries): Promise<string> {
    return trip.createTrip(this.client, await this.signedInUserId(), input, failed)
  }

  async updateTrip(tripId: string, known: readonly TripDetails[], details: TripDetails): Promise<void> {
    return trip.updateTrip(this.client, await this.author(tripId), tripId, known, details)
  }

  async deleteTrip(tripId: string): Promise<void> {
    return trip.deleteTrip(this.client, await this.signedInUserId(), tripId)
  }

  async joinTrip({ token, fullName, nickname }: JoinTripInput): Promise<string> {
    const { data, error } = await this.client.rpc('join_trip', {
      p_token: token,
      p_full_name: fullName,
      p_nickname: nickname,
    })
    if (error) throw error
    return data as string
  }

  async getInviteInfo(token: string): Promise<InviteInfo | null> {
    const { data, error } = await this.client.rpc('invite_info', { p_token: token })
    if (error) throw error
    const row = (data ?? [])[0]
    if (!row) return null
    return {
      tripId: row.trip_id,
      tripName: row.trip_name,
      inviteRole: row.invite_role,
      valid: row.valid,
    }
  }

  // ── Per-trip reads ───────────────────────────────────────────────────────

  async getSnapshot(tripId: string): Promise<TripSnapshot> {
    const userId = await this.currentUserId()

    const { data: trip, error: tripErr } = await this.client
      .from('trips')
      .select('*')
      .eq('id', tripId)
      .retry(false) // the query on top of this tries again already
      .maybeSingle()
    if (tripErr) throw tripErr
    if (!trip) throw new Error('Trip not found, or you no longer have access to it.')

    const [membersRes, paymentsRes, expensesRes, stopsRes, mediaRes, logRes] = await Promise.all([
      this.client.from('members').select('*').eq('trip_id', trip.id).order('sort_order'),
      this.client.from('contributions').select('*').eq('trip_id', trip.id).order('created_at', { ascending: false }),
      this.client.from('expenses').select('*').eq('trip_id', trip.id),
      this.client.from('stops').select('*').eq('trip_id', trip.id).order('order_index'),
      this.client.from('media').select('*').eq('trip_id', trip.id).order('created_at', { ascending: false }),
      this.client.from('activity_log').select('*').eq('trip_id', trip.id).order('created_at', { ascending: false }),
    ])
    for (const res of [membersRes, paymentsRes, expensesRes, stopsRes, mediaRes, logRes]) {
      if (res.error) throw res.error
    }

    const memberRows = (membersRes.data ?? []) as MemberRow[]
    const paymentRows = (paymentsRes.data ?? []) as PaymentRow[]
    const members = memberRows.map((m) => mapMember(m, paymentRows, userId))

    // user_id → display name, for "recorded by" and the gallery's "added by".
    const nameByUserId = new Map<string, string>(
      memberRows.filter((m) => m.user_id).map((m) => [m.user_id as string, m.name]),
    )

    this.ctxByTrip.set(trip.id, {
      tripId: trip.id,
      userId,
      actorName: members.find((m) => m.isYou)?.name ?? 'Route Head',
      members,
    })

    return {
      tripName: trip.name,
      perHeadFee: trip.per_head_amount,
      members,
      payments: paymentRows.map((p) => ({
        id: p.id,
        memberId: p.member_id,
        amount: p.amount,
        recordedBy: nameByUserId.get(p.recorded_by ?? '') ?? '',
        recordedById: p.recorded_by,
        createdAt: p.created_at,
      })),
      expenses: (expensesRes.data ?? []).map((e) => ({
        id: e.id,
        title: e.title,
        cat: e.category as CategoryKey,
        payer: e.paid_by ?? '',
        date: e.date_label ?? '',
        spentOn: e.spent_on,
        amount: e.amount,
        createdById: e.created_by,
        createdAt: e.created_at,
      })),
      log: (logRes.data ?? []).map((l) => ({
        who: l.actor_name,
        kind: l.kind,
        detail: l.detail,
        time: formatRelativeTime(l.created_at),
      })),
      stops: (stopsRes.data ?? []).map(route.mapStop),
      media: (mediaRes.data ?? []).map((m) => ({
        id: m.id,
        place: m.place,
        quality: m.quality_label,
        device: m.device,
        isVideo: m.is_video,
        ratio: m.ratio,
        c1: m.c1 ?? '#7ed0a8',
        c2: m.c2 ?? '#2e9e6e',
        thumbPath: m.storage_path_thumb,
        originalPath: m.storage_path_original,
        originalProvider: m.original_provider === 'drive' ? 'drive' : 'supabase',
        uploaderName: m.uploader_user_id ? nameByUserId.get(m.uploader_user_id) ?? null : null,
        isMine: userId !== null && m.uploader_user_id === userId,
        locationTag: m.location_tag,
      })),
    }
  }

  async listMembers(tripId: string): Promise<MemberDetail[]> {
    const { data, error } = await this.client
      .from('members')
      .select('*')
      .eq('trip_id', tripId)
      .order('sort_order')
    if (error) throw error
    return (data ?? []).map(mapMemberDetail)
  }

  async listAnnouncements(tripId: string): Promise<Announcement[]> {
    const userId = await this.currentUserId()
    const { data, error } = await this.client
      .from('announcements')
      .select('*')
      .eq('trip_id', tripId)
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) throw error
    return (data ?? []).map((a) => ({
      id: a.id,
      authorName: a.author_name,
      isMine: userId !== null && a.author_user_id === userId,
      body: a.body,
      pinned: a.pinned,
      createdAt: a.created_at,
    }))
  }

  async listInvites(tripId: string): Promise<TripInvite[]> {
    const { data, error } = await this.client
      .from('trip_invites')
      .select('*')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: false })
    if (error) throw error
    return (data ?? []).map(mapInvite)
  }

  // ── Per-trip writes ──────────────────────────────────────────────────────

  async addExpense(tripId: string, input: NewExpenseInput): Promise<PoolWrite> {
    return pool.addExpense(this.client, this.ctx(tripId), input)
  }

  async updateExpense(tripId: string, input: UpdateExpenseInput, isRetry: boolean): Promise<PoolWrite> {
    return pool.updateExpense(this.client, this.ctx(tripId), input, isRetry)
  }

  async deleteExpense(tripId: string, expense: Expense, isRetry: boolean): Promise<PoolWrite> {
    return pool.deleteExpense(this.client, this.ctx(tripId), expense, isRetry)
  }

  async recordPayment(tripId: string, input: NewPaymentInput): Promise<PoolWrite> {
    return pool.recordPayment(this.client, this.ctx(tripId), input)
  }

  async updatePayment(tripId: string, input: UpdatePaymentInput, isRetry: boolean): Promise<PoolWrite> {
    return pool.updatePayment(this.client, this.ctx(tripId), input, isRetry)
  }

  async deletePayment(tripId: string, payment: Payment, isRetry: boolean): Promise<PoolWrite> {
    return pool.deletePayment(this.client, this.ctx(tripId), payment, isRetry)
  }

  async uploadMedia(tripId: string, input: NewMediaInput): Promise<void> {
    return media.uploadMedia(this.client, this.ctx(tripId), input)
  }

  async deleteMedia(item: MediaItem): Promise<void> {
    return media.deleteMedia(this.client, item)
  }

  async addStop(tripId: string, stop: Stop): Promise<void> {
    return route.addStop(this.client, tripId, stop)
  }

  async updateStop(tripId: string, known: readonly Stop[], stop: Stop): Promise<void> {
    return route.updateStop(this.client, tripId, known, stop)
  }

  async removeStop(id: string): Promise<(() => Promise<void>) | null> {
    return route.removeStop(this.client, id)
  }

  async liveWeather(): Promise<Map<string, Weather>> {
    return route.liveWeather(this.client)
  }

  async listPositions(tripId: string, since: Date): Promise<LivePosition[]> {
    return route.listPositions(this.client, tripId, since)
  }

  async sharePosition(tripId: string, position: Position): Promise<void> {
    return route.sharePosition(this.client, tripId, await this.signedInUserId(), position)
  }

  async clearPosition(tripId: string): Promise<void> {
    return route.clearPosition(this.client, tripId, await this.signedInUserId())
  }

  async postAnnouncement(tripId: string, { id, body, pinned }: PostAnnouncementInput): Promise<void> {
    const author = await this.author(tripId)
    const row = { id, trip_id: tripId, author_user_id: author.userId, author_name: author.name, body, pinned }
    // One that is there already was posted by an earlier try, and may have been reworded since.
    const { error } = await this.client.from('announcements').upsert(row, { ignoreDuplicates: true })
    if (error) throw error
  }

  async updateAnnouncement(id: string, change: AnnouncementChange): Promise<void> {
    return changeRow(this.client, 'announcements', id, change, 'Only the person who posted this, or the Route Head, can change it.')
  }

  async deleteAnnouncement(id: string): Promise<void> {
    await removeRow(this.client, 'announcements', id, 'Only the person who posted this, or the Route Head, can delete it.')
  }

  async createInvite(tripId: string, { id, role, maxUses, expiresAt }: CreateInviteInput): Promise<TripInvite> {
    const userId = await this.currentUserId()
    const { data, error } = await this.client
      .from('trip_invites')
      .upsert({
        id,
        trip_id: tripId,
        role: role ?? 'member',
        max_uses: maxUses ?? null,
        expires_at: expiresAt ?? null,
        created_by: userId,
      })
      .select('*')
      .single()
    if (error) throw error
    return mapInvite(data)
  }

  async setInviteActive(id: string, active: boolean): Promise<void> {
    return changeRow(this.client, 'trip_invites', id, { active }, 'Only the Route Head can change invite links.')
  }

  async setMemberRole(memberId: string, role: MemberRole): Promise<void> {
    const { error } = await this.client.rpc('set_member_role', {
      p_member_id: memberId,
      p_role: role,
    })
    if (error) throw error
  }

  async removeMember(memberId: string): Promise<void> {
    // The database deletes a member's payments along with them, and the list on screen can be out of date.
    const payments = await this.client.from('contributions').select('id').eq('member_id', memberId).limit(1)
    if (payments.error) throw payments.error
    if (payments.data.length > 0) throw new Error('They have payments in the pool. Remove those first.')

    const { error } = await this.client.rpc('remove_member', { p_member_id: memberId })
    if (error) throw error
  }

  async updateMyOnboarding({ tripId, fullName, nickname, priorContributionNote }: OnboardingInput): Promise<void> {
    const userId = await this.currentUserId()
    if (!userId) throw new Error('You must be signed in to update your profile.')

    const patch: DB['public']['Tables']['members']['Update'] = {}
    if (fullName !== undefined) patch.full_name = fullName
    if (nickname !== undefined) patch.nickname = nickname
    // The name that everyone sees next to payments and photos.
    if (nickname) {
      patch.name = nickname
      patch.initials = [...nickname][0].toUpperCase()
    }
    if (priorContributionNote !== undefined) patch.prior_contribution_note = priorContributionNote

    const { data, error } = await this.client
      .from('members')
      .update(patch)
      .eq('trip_id', tripId)
      .eq('user_id', userId)
      .select('id')
    if (error) throw error
    if (data.length === 0) throw new Error('You are not on this trip any more.')
  }

  // ── Media URLs ───────────────────────────────────────────────────────────

  async getThumbUrl(item: MediaItem): Promise<string | null> {
    return media.thumbUrl(this.client, item)
  }

  async getOriginalUrl(item: MediaItem): Promise<string> {
    return media.originalUrl(this.client, item)
  }

  async getViewSource(item: MediaItem): Promise<MediaViewSource> {
    return media.viewSource(this.client, item)
  }
}
