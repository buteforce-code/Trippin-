import { expect, test } from 'vitest'
import { label, personIcon, stopIcon } from './mapMarkers'

const HOSTILE = '<img src=x onerror=alert(1)>'

test('what people call themselves stays text on the map', () => {
  for (const element of [label(HOSTILE), personIcon(HOSTILE, 'red', true).options.html as HTMLElement]) {
    expect(element.textContent).toBe(HOSTILE)
    expect(element.querySelector('img')).toBeNull()
  }
})

test('a colour can only be a colour', () => {
  const html = personIcon('A', 'red;background-image:url(https://example.test/x)', false).options.html as HTMLElement
  expect(html.outerHTML).not.toContain('example.test')
  expect((personIcon('A', '#12C2C2', false).options.html as HTMLElement).outerHTML).toContain('rgb(18, 194, 194)')
})

test('the current stop stands out', () => {
  const [current, other] = [true, false].map((isCurrent) => (stopIcon(isCurrent).options.html as HTMLElement).style.background)
  expect(current).not.toBe(other)
})
