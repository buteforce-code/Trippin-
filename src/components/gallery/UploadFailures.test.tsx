import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Upload } from '../../hooks/uploads'
import { UploadFailures } from './UploadFailures'

vi.mock('../../providers/TripProvider', () => ({ useTrip: () => ({ currentTripId: 't1', trips: [{ id: 't1', name: 'Coorg' }, { id: 't2', name: 'Beach Trip' }] }) }))

const failed = (name: string, changes: Partial<Upload> = {}): Upload => ({ tripId: 't1', id: name, file: new File(['x'], name), status: 'error', error: new Error('Too large.'), ...changes })
const onRetry = vi.fn()
const onDismiss = vi.fn()
const show = (...files: Upload[]) => render(<UploadFailures failed={files} onRetry={onRetry} onDismiss={onDismiss} />)
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('files that did not upload', () => {
  beforeEach(() => {
    onRetry.mockReset()
    onDismiss.mockReset()
  })

  it('are listed by reason, with the trip when it is not the one on screen', () => {
    show(failed('a.jpg'), failed('b.jpg'), failed('c.jpg', { tripId: 't2' }), failed('d.jpg', { tripId: 't3' }))
    const text = screen.getByRole('alert').textContent
    expect(text).toContain('4 files didn’t upload')
    expect(text).toContain('Too large. (a.jpg, b.jpg)')
    expect(text).toContain('Too large. (c.jpg, for Beach Trip)')
    expect(text).toContain('Too large. (d.jpg, for a trip you are no longer in)')
  })

  it('that are still on the phone are dismissed with one tap', () => {
    show(failed('a.jpg'))
    click('Dismiss')
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it('that exist nowhere else are only deleted after a second tap', () => {
    show(failed('a.jpg'), failed('instant.jpg', { isOnlyCopy: true }))
    click('Dismiss')
    expect(onDismiss).not.toHaveBeenCalled()
    click('Keep')
    click('Dismiss')
    click('Delete for good')
    expect(onDismiss).toHaveBeenCalledOnce()
  })
})
