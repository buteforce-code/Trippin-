/** Markers for the trip map. Names and colours come from other people, so they never go in as HTML. */
import L from 'leaflet'

function box(css: string, text = ''): HTMLDivElement {
  const element = document.createElement('div')
  element.style.cssText = css
  element.textContent = text
  return element
}

const INITIALS =
  "position:absolute;inset:0;border-radius:50%;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;font-family:'Baloo 2',sans-serif;"

export function personIcon(initials: string, color: string, isYou: boolean): L.DivIcon {
  const pulse = box('position:absolute;inset:0;border-radius:50%;animation:livePulse 2s ease-out infinite;')
  const face = box(`${INITIALS}border:3px solid #fff;box-shadow:0 3px 12px rgba(0,0,0,.45)${isYou ? ',0 0 0 3px var(--accent)' : ''};`, initials)
  for (const part of [pulse, face]) part.style.backgroundColor = color
  const html = box('position:relative;width:40px;height:40px;')
  html.append(pulse, face)
  return L.divIcon({ className: 'live-marker', iconSize: [40, 40], iconAnchor: [20, 20], html })
}

export function stopIcon(isCurrent: boolean): L.DivIcon {
  const color = isCurrent ? 'var(--accent)' : 'var(--primary-d)'
  const html = box(`width:16px;height:16px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 2px 7px rgba(0,0,0,.35);`)
  return L.divIcon({ className: 'stop-marker', iconSize: [16, 16], iconAnchor: [8, 8], html })
}

export function label(text: string): HTMLElement {
  return box('', text)
}
