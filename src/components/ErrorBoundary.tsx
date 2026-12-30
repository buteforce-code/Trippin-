import { Component, type ReactNode } from 'react'
import { card, primaryBtn, screenWrap, subtle } from './onboarding/formStyles'
import focus from './ui/focus.module.css'

interface ErrorBoundaryState {
  hasFailed: boolean
}

/**
 * Catches a crash, and a screen whose code file is gone because a newer version was published.
 * Either one used to leave a blank page. A reload fetches the current version.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasFailed: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasFailed: true }
  }

  render() {
    if (!this.state.hasFailed) return this.props.children
    return (
      <div className="app-bg" data-theme="lagoon" style={{ alignItems: 'center' }}>
        <div style={screenWrap}>
          <div role="alert" style={{ ...card, textAlign: 'center' }}>
            <div style={{ fontSize: 36, lineHeight: 1 }} aria-hidden="true">🛟</div>
            <div style={{ fontSize: 17, fontWeight: 800, fontFamily: "'Baloo 2',sans-serif", marginTop: 10 }}>This screen didn’t open</div>
            <div style={subtle}>Reload to get the latest version and carry on. Everything already saved is safe.</div>
            <button type="button" onClick={() => window.location.reload()} className={`pressable ${focus.ringOnDark}`} style={primaryBtn}>
              Reload
            </button>
            <div style={{ ...subtle, marginTop: 14 }}>
              <a href="/my-trips" style={{ color: 'var(--primary-d)', fontWeight: 800 }}>Go to your trips</a>
            </div>
          </div>
        </div>
      </div>
    )
  }
}
