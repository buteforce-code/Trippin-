import { describe, expect, it } from 'vitest'
import { shortLabelFromISO, tripDatesLabel, tripDayLabel } from './time'

const [START, END] = ['2026-06-28', '2026-06-30']

describe('where a trip is in its days', () => {
  it.each([
    ['2026-06-27', `Starts ${shortLabelFromISO(START)}`],
    ['2026-06-28', 'Day 1 of 3'],
    ['2026-06-30', 'Day 3 of 3'],
    ['2026-07-01', `Ended ${shortLabelFromISO(END)}`],
  ])('on %s says %s', (today, label) => {
    expect(tripDayLabel(START, END, today)).toBe(label)
  })

  it('says only what it knows when a date is missing', () => {
    expect(tripDayLabel(null, null, START)).toBe('')
    expect(tripDayLabel(null, END, START)).toBe('')
    expect(tripDayLabel(START, null, '2026-12-30')).toBe(`Started ${shortLabelFromISO(START)}`)
  })

  it('counts across a month that ends, and a change of clocks', () => {
    expect(tripDayLabel('2026-03-28', '2026-04-02', '2026-04-01')).toBe('Day 5 of 6')
  })
})

describe('the dates of a trip', () => {
  it.each([
    [START, END, `${shortLabelFromISO(START)} to ${shortLabelFromISO(END)}`],
    [START, START, shortLabelFromISO(START)],
    [START, null, `From ${shortLabelFromISO(START)}`],
    [null, END, `Until ${shortLabelFromISO(END)}`],
    [null, null, 'No dates yet'],
  ])('%s, %s → %s', (start, end, label) => {
    expect(tripDatesLabel(start, end)).toBe(label)
  })
})
