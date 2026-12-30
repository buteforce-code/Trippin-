import { useContext, useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { SheetHost } from './sheetHost'

interface SheetShellProps {
  onClose: () => void
  /** Keeps the sheet open while it saves, because closing it would hide a failure. */
  isBusy?: boolean
  children: ReactNode
  /** Accessible name for the dialog, announced by screen readers on open. */
  ariaLabel: string
  /** Buttons that stay in view while the content above them scrolls. */
  footer?: ReactNode
  /** Raise it for a sheet that opens on top of another one. */
  zIndex?: number
}

/** Slide-up bottom sheet with a dimmed backdrop and a grab handle. Escape closes it. */
export function SheetShell({ onClose, isBusy = false, children, ariaLabel, footer, zIndex = 40 }: SheetShellProps) {
  const host = useContext(SheetHost)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const opener = document.activeElement
    panel.current?.focus({ preventScroll: true })
    return () => {
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [])

  // On the document, because the key goes nowhere near the sheet once a tapped button has gone from it.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const topmost = [...document.querySelectorAll('[role="dialog"]')].at(-1)
      if (e.key !== 'Escape' || e.defaultPrevented || topmost !== panel.current) return
      e.preventDefault()
      if (!isBusy) onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose, isBusy])

  const sheet = (
    <div style={{ position: 'absolute', inset: 0, zIndex }}>
      <div onClick={isBusy ? undefined : onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(8,50,48,.45)', animation: 'kfade .2s ease' }} aria-hidden="true" />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '88%',
          overflow: 'hidden',
          outline: 'none',
          background: '#fff',
          borderRadius: '28px 28px 0 0',
          animation: 'ksheet .34s cubic-bezier(.2,.9,.3,1)',
        }}
      >
        <div style={{ minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: footer ? '10px 22px 2px' : '10px 22px 26px' }}>
          <div style={{ width: 44, height: 5, borderRadius: 3, background: '#dfeae7', margin: '0 auto 14px' }} />
          {children}
        </div>
        {footer && <div style={{ flex: 'none', padding: '10px 22px 26px' }}>{footer}</div>}
      </div>
    </div>
  )

  return host ? createPortal(sheet, host) : sheet
}
