import { describe, expect, it } from 'vitest'
import { readTrip, tripFormOf } from './tripForm'

const GOA = { name: 'Goa', perHeadAmount: 7000, startDate: '2026-06-28', endDate: null }

describe('the trip form', () => {
  it('gives back what it was opened with', () => {
    expect(readTrip(tripFormOf(GOA))).toEqual(GOA)
  })

  it.each([
    ['5,000', 5000],
    ['₹ 5000.50', 5001],
  ])('reads the fee %s', (perHead, perHeadAmount) => {
    expect(readTrip({ ...tripFormOf(GOA), perHead })).toMatchObject({ perHeadAmount })
  })

  it.each([
    [{ name: '  ' }, /name/i],
    [{ perHead: '' }, /how much each person/i],
    [{ perHead: '0' }, /how much each person/i],
    [{ endDate: '2026-06-27' }, /can’t end before it starts/i],
  ])('says what is wrong with %o', (typed, message) => {
    expect(readTrip({ ...tripFormOf(GOA), ...typed })).toMatch(message)
  })
})
