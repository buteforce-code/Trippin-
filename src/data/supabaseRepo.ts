/**
 * Supabase-backed TripRepository. Reads per-trip snapshots from the database;
 * writes to the money pool live in poolWrites.ts.
 *
 * The app is multi-trip: every read/write is scoped by an explicit `tripId`
 * supplied by TripProvider. A small per-trip write cache (names, for the log) is
 * populated on each getSnapshot.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'
import type {
  Announcement,
  CategoryKey,
  CreateInviteInput,
  CreateTripInput,
  Expense,
  InviteInfo,
  JoinTripInput,
  MediaItem,
  MediaViewSource,
  Member,
  MemberDetail,
  MemberRole,
  NewExpenseInput,
  NewPaymentInput,
  OnboardingInput,
  Payment,
  PoolWrite,
  PostAnnouncementInput,
  StopState,
  TripInvite,
  TripListItem,
  TripSnapshot,
  UpdateExpenseInput,
  UpdatePaymentInput,
  UploadMediaInput,
} from './types'
import type { TripRepository } from './repository'
import * as pool from './poolWrites'
import { formatRelativeTime } from '../lib/time'
import {
  classifyQuality,
  detectDevice,
  fileExtension,
  generateThumbnail,
  placeFromStopKey,
  readDimensions,
} from '../lib/media'
import { resumableUpload } from '../lib/resumableUpload'
import { resolveLocationTag } from '../lib/geo'

const ORIGINALS_BUCKET = 'media-originals'
const THUMBS_BUCKET = 'media-thumbnails'
/** Originals at/above this size go to Google Drive; smaller ones stay on Supabase. */
const LARGE_FILE_THRESHOLD = 10 * 1024 * 1024 // 10 MB

/** PUT a file's bytes to a Drive resumable session URI; returns the new file id. */
async function drivePutOriginal(uploadUrl: string, file: File): Promise<string> {
  const resp = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  })
  if (!resp.ok) throw new Error(`Drive upload failed (${resp.status})`)
  const data = await resp.json()
  if (!data?.id) throw new Error('Drive upload returned no file id')
  return data.id as string
}

type DB = Database
type MemberRow = DB['public']['Tables']['members']['Row']
type PaymentRow = DB['public']['Tables']['contributions']['Row']

function mapStopState(state: DB['public']['Enums']['stop_state']): StopState {
  return state === 'upcoming' ? 'up' : state
}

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
      .select('id, name, per_head_amount')
      .in('id', tripIds)
      .order('created_at', { ascending: true })
    if (tripErr) throw tripErr

    const memberByTrip = new Map(rows.map((r) => [r.trip_id, r]))
    return (trips ?? []).map((t) => {
      const m = memberByTrip.get(t.id)
      return {
        id: t.id,
        name: t.name,
        perHeadAmount: t.per_head_amount,
        myRole: (m?.role ?? 'member') as MemberRole,
        myOnboardingComplete: Boolean(m?.nickname && m.nickname.trim()),
      }
    })
  }

  async createTrip({ name, perHead, fullName, nickname, startDate, endDate }: CreateTripInput): Promise<string> {
    const { data, error } = await this.client.rpc('create_trip', {
      p_name: name,
      p_per_head: perHead,
      p_full_name: fullName,
      p_nickname: nickname,
    })
    if (error) throw error
    const tripId = data as string

    if (startDate || endDate) {
      const patch: { start_date?: string; end_date?: string } = {}
      if (startDate) patch.start_date = startDate
      if (endDate) patch.end_date = endDate
      await this.client.from('trips').update(patch).eq('id', tripId)
    }

    return tripId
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
      stops: (stopsRes.data ?? []).map((s) => ({
        name: s.name,
        dates: s.date_label ?? '',
        note: s.note ?? '',
        state: mapStopState(s.state),
        icon: s.weather_icon ?? '',
        temp: s.temp ?? '',
        cond: s.condition ?? '',
        lat: s.lat,
        lng: s.lng,
      })),
      media: (mediaRes.data ?? []).map((m) => ({
        id: m.id,
        place: m.place,
        stop: m.stop_key ?? '',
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
    return (data ?? []).map((i) => ({
      id: i.id,
      token: i.token,
      role: i.role,
      expiresAt: i.expires_at,
      maxUses: i.max_uses,
      uses: i.uses,
      active: i.active,
    }))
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

  async uploadMedia(tripId: string, { files, stopKey }: UploadMediaInput): Promise<void> {
    const ctx = this.ctx(tripId)
    const device = detectDevice()

    for (const file of files) {
      const dims = await readDimensions(file).catch(() => ({ width: 0, height: 0, isVideo: file.type.startsWith('video/') }))
      const mediaId = crypto.randomUUID()
      const thumbPath = `${ctx.tripId}/${mediaId}/thumb.jpg`

      // Location tag — every upload (incl. in-app Instants) gets one when possible:
      // photo EXIF GPS first, else the device's current location. Best-effort.
      const locationTag = await resolveLocationTag(file).catch(() => null)

      // 1) Original — untouched. < 10 MB → Supabase Storage; ≥ 10 MB → Google Drive
      //    (free 15 GB, no per-file cap), so we pool both free tiers.
      let originalProvider: 'supabase' | 'drive'
      let originalRef: string
      if (file.size >= LARGE_FILE_THRESHOLD) {
        const fileName = `${ctx.tripId}__${mediaId}__original.${fileExtension(file)}`
        const { data: session, error: sessErr } = await this.client.functions.invoke('drive-media', {
          body: { op: 'create-upload', fileName, contentType: file.type || 'application/octet-stream', sizeBytes: file.size },
        })
        if (sessErr || !session?.uploadUrl) {
          throw new Error(sessErr?.message ?? 'Could not start the Drive upload for this large file.')
        }
        originalRef = await drivePutOriginal(session.uploadUrl, file)
        originalProvider = 'drive'
      } else {
        const originalPath = `${ctx.tripId}/${mediaId}/original.${fileExtension(file)}`
        await resumableUpload({
          bucket: ORIGINALS_BUCKET,
          objectName: originalPath,
          file,
          contentType: file.type || 'application/octet-stream',
        })
        originalRef = originalPath
        originalProvider = 'supabase'
      }

      // 2) Thumbnail — always on Supabase (tiny, keeps the grid fast + RLS-gated).
      let storedThumb: string | null = null
      const thumb = await generateThumbnail(file, dims).catch(() => null)
      if (thumb) {
        const { error: thumbErr } = await this.client.storage
          .from(THUMBS_BUCKET)
          .upload(thumbPath, thumb, { contentType: 'image/jpeg', upsert: true })
        if (!thumbErr) storedThumb = thumbPath
      }

      // 3) Metadata row.
      const { error: rowErr } = await this.client.from('media').insert({
        trip_id: ctx.tripId,
        stop_key: stopKey,
        place: locationTag ?? placeFromStopKey(stopKey),
        location_tag: locationTag,
        uploader_user_id: ctx.userId,
        device,
        quality_label: classifyQuality(dims.width, dims.height),
        is_video: dims.isVideo,
        ratio: dims.width && dims.height ? `${dims.width}/${dims.height}` : '1/1',
        storage_path_original: originalRef,
        original_provider: originalProvider,
        storage_path_thumb: storedThumb,
        width: dims.width || null,
        height: dims.height || null,
        bytes: file.size,
      })
      if (rowErr) throw rowErr
    }
  }

  async postAnnouncement(tripId: string, { body, pinned }: PostAnnouncementInput): Promise<void> {
    const ctx = this.ctxByTrip.get(tripId)
    const userId = ctx?.userId ?? (await this.currentUserId())
    const { error } = await this.client.from('announcements').insert({
      trip_id: tripId,
      author_user_id: userId,
      author_name: ctx?.actorName ?? 'Route Head',
      body,
      pinned: Boolean(pinned),
    })
    if (error) throw error
  }

  async createInvite(tripId: string, { role, maxUses, expiresAt }: CreateInviteInput): Promise<TripInvite> {
    const userId = await this.currentUserId()
    const { data, error } = await this.client
      .from('trip_invites')
      .insert({
        trip_id: tripId,
        role: role ?? 'member',
        max_uses: maxUses ?? null,
        expires_at: expiresAt ?? null,
        created_by: userId,
      })
      .select('*')
      .single()
    if (error) throw error
    return {
      id: data.id,
      token: data.token,
      role: data.role,
      expiresAt: data.expires_at,
      maxUses: data.max_uses,
      uses: data.uses,
      active: data.active,
    }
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
    if (priorContributionNote !== undefined) patch.prior_contribution_note = priorContributionNote

    const { error } = await this.client
      .from('members')
      .update(patch)
      .eq('trip_id', tripId)
      .eq('user_id', userId)
    if (error) throw error
  }

  // ── Media URLs ───────────────────────────────────────────────────────────

  async getThumbUrl(item: MediaItem): Promise<string | null> {
    if (!item.thumbPath) return null
    const { data } = await this.client.storage.from(THUMBS_BUCKET).createSignedUrl(item.thumbPath, 3600)
    return data?.signedUrl ?? null
  }

  async getOriginalUrl(item: MediaItem): Promise<string | null> {
    if (!item.originalPath) return null
    // Drive-hosted originals: ask the edge function for a viewable/download link.
    if (item.originalProvider === 'drive') {
      const { data, error } = await this.client.functions.invoke('drive-media', {
        body: { op: 'get-view', fileId: item.originalPath },
      })
      if (error) return null
      return data?.downloadUrl ?? data?.viewUrl ?? null
    }
    const { data } = await this.client.storage
      .from(ORIGINALS_BUCKET)
      .createSignedUrl(item.originalPath, 3600, { download: true })
    return data?.signedUrl ?? null
  }

  async getViewSource(item: MediaItem): Promise<MediaViewSource | null> {
    if (!item.originalPath) return null
    // Drive: large video streams via Drive's embeddable player (iframe); images
    // via the lh3 content host. get-view also makes the file link-readable.
    if (item.originalProvider === 'drive') {
      const { data, error } = await this.client.functions.invoke('drive-media', {
        body: { op: 'get-view', fileId: item.originalPath },
      })
      if (error || !data) return null
      if (item.isVideo) return data.videoUrl ? { kind: 'iframe', url: data.videoUrl } : null
      return data.imageUrl ? { kind: 'image', url: data.imageUrl } : null
    }
    // Supabase: an inline (non-download) signed URL streams in <video>/<img>.
    const { data } = await this.client.storage
      .from(ORIGINALS_BUCKET)
      .createSignedUrl(item.originalPath, 3600)
    if (!data?.signedUrl) return null
    return { kind: item.isVideo ? 'video' : 'image', url: data.signedUrl }
  }
}
