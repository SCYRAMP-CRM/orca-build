// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PHONE_LAYOUT_MEDIA,
  TOUCH_KEYS_MEDIA,
  isPhoneLayout,
  isTouchKeyDevice,
  shouldShowTouchKeys
} from './phone-layout'
import { omitPhoneLocalUiFields } from './phone-local-ui-fields'

function stubScreen(matches: Record<string, boolean>, webClient = true): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matches[query] === true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined
  }))
  ;(window as unknown as { __ORCA_WEB_CLIENT__?: boolean }).__ORCA_WEB_CLIENT__ = webClient
}

afterEach(() => {
  vi.unstubAllGlobals()
  delete (window as unknown as { __ORCA_WEB_CLIENT__?: boolean }).__ORCA_WEB_CLIENT__
})

describe('phone layout rule', () => {
  it('needs a finger as the main pointer and a narrow or short screen', () => {
    expect(PHONE_LAYOUT_MEDIA).toContain('(pointer: coarse)')
    expect(PHONE_LAYOUT_MEDIA).toContain('max-width: 700px')
    expect(PHONE_LAYOUT_MEDIA).toContain('max-height: 500px')
  })

  it('is on for a phone in the web client', () => {
    stubScreen({ [PHONE_LAYOUT_MEDIA]: true })
    expect(isPhoneLayout()).toBe(true)
  })

  it('is off for a desktop or tablet screen', () => {
    stubScreen({ [PHONE_LAYOUT_MEDIA]: false })
    expect(isPhoneLayout()).toBe(false)
  })

  it('is never on in the desktop app, whatever the window size', () => {
    stubScreen({ [PHONE_LAYOUT_MEDIA]: true }, false)
    expect(isPhoneLayout()).toBe(false)
  })
})

describe('touch key visibility rule', () => {
  it('shows for a finger pointer in the browser or the installed app', () => {
    expect(shouldShowTouchKeys({ coarsePointer: true, standalone: false })).toBe(true)
    expect(shouldShowTouchKeys({ coarsePointer: true, standalone: true })).toBe(true)
  })

  it('hides for a mouse, also in an installed desktop app', () => {
    expect(shouldShowTouchKeys({ coarsePointer: false, standalone: false })).toBe(false)
    expect(shouldShowTouchKeys({ coarsePointer: false, standalone: true })).toBe(false)
  })

  it('reads the pointer media query, and the same answer in standalone mode', () => {
    stubScreen({ [TOUCH_KEYS_MEDIA]: true, '(display-mode: standalone)': true })
    expect(isTouchKeyDevice()).toBe(true)
    stubScreen({ [TOUCH_KEYS_MEDIA]: true, '(display-mode: standalone)': false })
    expect(isTouchKeyDevice()).toBe(true)
    stubScreen({ [TOUCH_KEYS_MEDIA]: false, '(display-mode: standalone)': true })
    expect(isTouchKeyDevice()).toBe(false)
  })
})

describe('phone-local saved fields', () => {
  it('keeps the side panel choice off the host while the phone layout is active', () => {
    const updates = { rightSidebarOpen: false, sidebarWidth: 300 }
    expect(omitPhoneLocalUiFields(updates, true)).toEqual({ sidebarWidth: 300 })
    expect(updates).toEqual({ rightSidebarOpen: false, sidebarWidth: 300 })
  })

  it('passes every update through on other screens', () => {
    const updates = { rightSidebarOpen: false, sidebarWidth: 300 }
    expect(omitPhoneLocalUiFields(updates, false)).toBe(updates)
  })
})
