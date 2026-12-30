import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('exifr', () => ({ default: { gps: () => Promise.resolve(undefined) } }))

const HOUR = 3_600_000
const photo = (age: number) => new File(['x'], 'a.jpg', { type: 'image/jpeg', lastModified: Date.now() - age })

describe('where a photo was taken', () => {
  const getCurrentPosition = vi.fn((found: (position: unknown) => void) => found({ coords: { latitude: 8.89, longitude: 76.6 } }))
  const fetchPlace = vi.fn()

  beforeEach(() => {
    vi.resetModules()
    getCurrentPosition.mockClear()
    fetchPlace.mockReset().mockResolvedValue({ ok: true, json: () => Promise.resolve({ city: 'Kollam' }) })
    vi.stubGlobal('fetch', fetchPlace)
    Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
  })

  it('is where the phone is, for one just taken', async () => {
    const { resolveLocationTag } = await import('./geo')
    expect(await resolveLocationTag(photo(0))).toBe('Kollam')
    await resolveLocationTag(photo(0))
    expect(getCurrentPosition).toHaveBeenCalledOnce()
  })

  it('stays open for an older one, which could be from anywhere', async () => {
    const { resolveLocationTag } = await import('./geo')
    expect(await resolveLocationTag(photo(30 * HOUR))).toBeNull()
    expect(getCurrentPosition).not.toHaveBeenCalled()
  })

  it('is looked up again after a failed try', async () => {
    fetchPlace.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const { resolveLocationTag } = await import('./geo')
    expect(await resolveLocationTag(photo(0))).toBeNull()
    expect(await resolveLocationTag(photo(0))).toBe('Kollam')
  })
})
