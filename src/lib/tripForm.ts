import type { TripDetails } from '../data/types'
import { parseAmount } from './money'

/** What is in the boxes, as typed. */
export interface TripForm {
  name: string
  perHead: string
  startDate: string
  endDate: string
}

export function tripFormOf({ name, perHeadAmount, startDate, endDate }: TripDetails): TripForm {
  return { name, perHead: String(perHeadAmount), startDate: startDate ?? '', endDate: endDate ?? '' }
}

/** The trip as typed, or what is wrong with it. */
export function readTrip({ name, perHead, startDate, endDate }: TripForm): TripDetails | string {
  if (!name.trim()) return 'Give the trip a name.'
  const perHeadAmount = parseAmount(perHead)
  if (!perHeadAmount) return 'Type how much each person pays in, like 5000.'
  if (startDate && endDate && endDate < startDate) return 'The trip can’t end before it starts.'
  return { name: name.trim(), perHeadAmount, startDate: startDate || null, endDate: endDate || null }
}
