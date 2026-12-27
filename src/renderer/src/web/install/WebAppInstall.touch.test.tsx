// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { InstallAppLine } from './WebAppInstall'

// The real touch rule (no mock): the offer follows the main pointer, never the screen width, so an unfolded foldable
// (about 750 px wide, a finger) gets it and a computer with a mouse, at any width, does not.

function screenOf(options: { width: number; touch: boolean }): void {
  Object.defineProperty(window, 'innerWidth', { value: options.width, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 830, configurable: true })
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
  Object.defineProperty(window.navigator, 'userAgent', {
    value: 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Safari/537.36',
    configurable: true
  })
  Object.defineProperty(window.navigator, 'platform', { value: 'Linux', configurable: true })
  window.matchMedia = ((query: string) => ({
    matches: query === '(pointer: coarse)' && options.touch,
    addEventListener() {},
    removeEventListener() {}
  })) as unknown as typeof window.matchMedia
  ;(window as { __ORCA_WEB_CLIENT__?: boolean }).__ORCA_WEB_CLIENT__ = true
  ;(window as { __orcaInstall?: unknown }).__orcaInstall = { event: null, installed: false }
}

afterEach(() => cleanup())

describe('install offer follows the finger, not the width', () => {
  it.each([390, 750, 1024, 1400])('touch screen %i px wide: the offer shows', (width) => {
    screenOf({ width, touch: true })
    render(<InstallAppLine />)
    expect(screen.getByRole('note')).toBeTruthy()
  })

  it.each([390, 750, 1280])('mouse, %i px wide: nothing', (width) => {
    screenOf({ width, touch: false })
    const { container } = render(<InstallAppLine />)
    expect(container.textContent).toBe('')
  })
})
