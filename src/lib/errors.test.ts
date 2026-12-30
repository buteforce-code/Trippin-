import { describe, expect, it } from 'vitest'
import { errorMessage } from './errors'

describe('errorMessage', () => {
  it('reads the plain objects Supabase rejects with', () => {
    expect(errorMessage({ code: 'P0001', message: 'This invite has expired' })).toBe('This invite has expired')
  })

  it('explains a lost connection in every browser’s wording', () => {
    for (const message of ['TypeError: Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) {
      expect(errorMessage({ message, code: '' })).toMatch(/can’t reach the server/i)
    }
  })

  it('explains a blocked write', () => {
    expect(errorMessage({ code: '42501', message: 'new row violates row-level security policy' })).toMatch(/permission/i)
  })

  it('keeps an Error’s own message and falls back when there is none', () => {
    expect(errorMessage(new Error('Nope'))).toBe('Nope')
    expect(errorMessage(undefined)).toMatch(/something went wrong/i)
    expect(errorMessage({}, 'Could not save.')).toBe('Could not save.')
  })
})
