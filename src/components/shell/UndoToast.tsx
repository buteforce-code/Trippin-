import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { PoolWrite } from '../../data/types'
import { errorMessage } from '../../lib/errors'
import focus from '../ui/focus.module.css'

const OFFER_MS = 9000
const DONE_MS = 2500

interface UndoToastProps {
  write: PoolWrite
  onClose: () => void
}

/** "Recorded Ravi's payment · ₹5,000 [Undo]". Leaves by itself unless it is being touched or focused, or the undo failed. */
export function UndoToast({ write, onClose }: UndoToastProps) {
  const undo = useMutation({ mutationFn: write.undo })
  const [isHeld, setHeld] = useState(false)

  useEffect(() => {
    if (undo.isPending || undo.isError || isHeld) return
    const timer = setTimeout(onClose, undo.isSuccess ? DONE_MS : OFFER_MS)
    return () => clearTimeout(timer)
  }, [undo.isPending, undo.isError, undo.isSuccess, isHeld, onClose])

  const text = undo.isSuccess ? 'Undone' : undo.error ? `Couldn’t undo. ${errorMessage(undo.error)}` : write.detail

  return (
    <div
      data-unsaved // a reload would take the undo away
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--ink)', color: '#fff', borderRadius: 16, padding: '6px 6px 6px 16px', boxShadow: '0 14px 34px rgba(8,50,48,.4)', animation: 'krise .25s ease', pointerEvents: 'auto' }}
    >
      <div style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700, lineHeight: 1.35, padding: '8px 0' }}>{text}</div>
      {!undo.isSuccess && (
        <button
          type="button"
          onClick={() => undo.mutate()}
          disabled={undo.isPending}
          className={`pressable ${focus.ringOnDark}`}
          style={{ border: 'none', cursor: 'pointer', flex: 'none', background: 'var(--sun)', color: 'var(--ink)', fontWeight: 800, fontSize: 13, padding: '12px 15px', borderRadius: 12 }}
        >
          {undo.isPending ? 'Undoing…' : undo.error ? 'Try again' : 'Undo'}
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss"
        className={`pressable ${focus.ringOnDark}`}
        style={{ border: 'none', cursor: 'pointer', flex: 'none', background: 'transparent', color: '#fff', fontSize: 15, fontWeight: 700, width: 38, height: 42 }}
      >
        ✕
      </button>
    </div>
  )
}
