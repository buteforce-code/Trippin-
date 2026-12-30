import focus from '../ui/focus.module.css'

interface AmountFieldProps {
  value: string
  onChange: (text: string) => void
  label: string
}

/** Large rupee input. The text is kept as typed; read it with `parseAmount`. */
export function AmountField({ value, onChange, label }: AmountFieldProps) {
  return (
    <div style={{ background: 'var(--bg)', borderRadius: 18, padding: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 16 }}>
      <span style={{ fontSize: 30, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif", color: 'var(--muted)' }}>₹</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="numeric"
        placeholder="0"
        aria-label={label}
        className={focus.ring}
        style={{ border: 'none', background: 'transparent', fontSize: 40, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif", color: 'var(--ink)', width: 180, textAlign: 'center' }}
      />
    </div>
  )
}
