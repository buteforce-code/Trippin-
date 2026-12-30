import { describe, expect, it } from 'vitest'
import type { Stop } from '../data/types'
import { formOf, readStop } from './stopForm'

const VARKALA: Stop = { id: 's1', name: 'Varkala', dates: 'Jun 26 to 28', nights: 2, note: 'Cliff walk', state: 'up', icon: '☀️', temp: '29°', cond: 'Sunny', lat: 8.7379, lng: 76.7163 }
const EMPTY: Stop = { ...VARKALA, name: 'Kollam', dates: '', nights: null, note: '', icon: '', temp: '', cond: '', lat: null, lng: null }
const typed = (change: object) => readStop('s1', { ...formOf(VARKALA), ...change })

describe('a stop in the form', () => {
  it.each([VARKALA, EMPTY])('is saved as it was when nothing is changed', (stop) => {
    expect(readStop('s1', formOf(stop))).toEqual(stop)
  })

  it.each(['8.7379, 76.7163', '8.7379,76.7163', '(8.7379, 76.7163)', ' 8.7379 76.7163 ', '8.7379° N, 76.7163° E'])('takes the map position %s', (position) => {
    expect(typed({ position })).toMatchObject({ lat: 8.7379, lng: 76.7163 })
  })

  it('takes places south and west of zero', () => {
    expect(typed({ position: '-22.95, -43.21' })).toMatchObject({ lat: -22.95, lng: -43.21 })
  })

  it.each(['8.7379', 'Varkala beach', '91, 76', '8.7, 181', '8,7379 76,7163', '8.7379° S, 76.7163° W'])('asks again about the map position %s', (position) => {
    expect(typed({ position })).toMatch(/two numbers/)
  })

  it('forgets a map position that is cleared', () => {
    expect(typed({ position: ' ' })).toMatchObject({ lat: null, lng: null })
  })

  it.each(['two', '1.5', '-1'])('asks again about %s nights', (nights) => {
    expect(typed({ nights })).toMatch(/whole number/)
  })

  it('needs a name', () => {
    expect(typed({ name: '  ' })).toMatch(/name/)
  })
})
