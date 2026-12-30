import type { CSSProperties } from 'react'
import { MUTED_TEXT } from '../ui/a11y'

export const SHEET_TITLE: CSSProperties = { fontSize: 20, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif", marginBottom: 4 }

export const SHEET_SUBTITLE: CSSProperties = { fontSize: 12.5, color: MUTED_TEXT, fontWeight: 600, marginBottom: 16 }

export const FIELD_LABEL: CSSProperties = {
  fontSize: 12,
  fontWeight: 800,
  color: MUTED_TEXT,
  marginBottom: 9,
  textTransform: 'uppercase',
  letterSpacing: '.4px',
}

export const TEXT_INPUT: CSSProperties = {
  width: '100%',
  border: '1.5px solid #e3efec',
  background: 'var(--bg)',
  borderRadius: 14,
  padding: '13px 15px',
  fontSize: 14,
  fontWeight: 600,
  color: 'var(--ink)',
  boxSizing: 'border-box',
}

export const PRIMARY_BUTTON: CSSProperties = {
  width: '100%',
  border: 'none',
  cursor: 'pointer',
  fontFamily: "'Baloo 2',sans-serif",
  fontWeight: 800,
  fontSize: 16,
  padding: 16,
  borderRadius: 18,
  color: '#fff',
  background: 'linear-gradient(135deg,var(--primary),var(--primary-d))',
  boxShadow: '0 12px 24px var(--shadow)',
}

export const MONEY_IN_BUTTON: CSSProperties = {
  ...PRIMARY_BUTTON,
  background: 'linear-gradient(135deg,var(--green),#1f9b62)',
  boxShadow: '0 12px 24px rgba(43,182,115,.4)',
}

const CHOICE: CSSProperties = { flex: 1, cursor: 'pointer', fontWeight: 800, fontSize: 13.5, padding: 13, borderRadius: 16 }

/** The safe half of a two-step delete. */
export const KEEP_BUTTON: CSSProperties = { ...CHOICE, border: '1.5px solid #e3efec', background: '#fff', color: 'var(--ink)' }

export const DANGER_BUTTON: CSSProperties = { ...CHOICE, border: 'none', background: '#c9402a', color: '#fff' }
