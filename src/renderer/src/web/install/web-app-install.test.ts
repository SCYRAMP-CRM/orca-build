// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  INSTALL_CHANGE_EVENT,
  ensureInstallCapture,
  isChromiumBrowser,
  isIosDevice,
  promptInstall,
  readInstallEnvironment,
  resolveInstallState,
  type BeforeInstallPromptEvent,
  type InstallEnvironment
} from './web-app-install'

const base: InstallEnvironment = {
  standalone: false,
  installed: false,
  inNativeApp: false,
  secureContext: true,
  hasPrompt: false,
  ios: false,
  chromium: true
}
const state = (patch: Partial<InstallEnvironment>) => resolveInstallState({ ...base, ...patch })

describe('install state', () => {
  it('offers the browser prompt on Android Chrome once the browser fired it', () => {
    expect(state({ hasPrompt: true })).toBe('prompt')
  })
  it('shows the Share steps on iPhone and iPad Safari', () => {
    expect(state({ ios: true, chromium: false })).toBe('ios-steps')
    expect(state({ ios: true, chromium: false, secureContext: false })).toBe('ios-steps')
  })
  it('says plainly that a plain http address cannot install', () => {
    expect(state({ secureContext: false, chromium: true })).toBe('insecure')
  })
  it('says so when a Chrome-type browser has not offered the install', () => {
    expect(state({})).toBe('not-offered')
  })
  it('says so when the browser has no install at all', () => {
    expect(state({ chromium: false })).toBe('unsupported')
  })
  it('hides everything when already installed or opened as the app', () => {
    expect(state({ standalone: true, hasPrompt: true })).toBe('hidden')
    expect(state({ installed: true })).toBe('hidden')
    expect(state({ standalone: true, ios: true })).toBe('hidden')
    expect(state({ inNativeApp: true, hasPrompt: true })).toBe('hidden')
  })
})

describe('device detection', () => {
  it('knows iPhone, iPad and an iPad that says it is a Mac', () => {
    expect(isIosDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', 'iPhone', 5)).toBe(true)
    expect(isIosDevice('Mozilla/5.0 (iPad; CPU OS 17_0)', 'iPad', 5)).toBe(true)
    expect(isIosDevice('Mozilla/5.0 (Macintosh)', 'MacIntel', 5)).toBe(true)
    expect(isIosDevice('Mozilla/5.0 (Macintosh)', 'MacIntel', 0)).toBe(false)
    expect(isIosDevice('Mozilla/5.0 (Linux; Android 14)', 'Linux armv8l', 5)).toBe(false)
  })
  it('knows Chromium browsers', () => {
    expect(
      isChromiumBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36')
    ).toBe(true)
    expect(
      isChromiumBrowser('Mozilla/5.0 (Linux; Android 14) SamsungBrowser/25.0 Chrome/121.0')
    ).toBe(true)
    expect(
      isChromiumBrowser('Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0')
    ).toBe(false)
  })
})

function fakePrompt(outcome: 'accepted' | 'dismissed'): BeforeInstallPromptEvent {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as BeforeInstallPromptEvent
  event.prompt = vi.fn(async () => {})
  event.userChoice = Promise.resolve({ outcome })
  return event
}

describe('capturing the browser install offer', () => {
  beforeEach(() => {
    delete (window as { __orcaInstall?: unknown }).__orcaInstall
  })

  it('keeps the event that fired and tells listeners', () => {
    ensureInstallCapture(window)
    const changed = vi.fn()
    window.addEventListener(INSTALL_CHANGE_EVENT, changed)
    const event = fakePrompt('accepted')
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(readInstallEnvironment(window).hasPrompt).toBe(true)
    expect(changed).toHaveBeenCalled()
    window.removeEventListener(INSTALL_CHANGE_EVENT, changed)
  })

  it('uses an event the page script of web-index.html caught before the app loaded', () => {
    ;(window as { __orcaInstall?: unknown }).__orcaInstall = {
      event: fakePrompt('accepted'),
      installed: false
    }
    expect(readInstallEnvironment(window).hasPrompt).toBe(true)
  })

  it('opens the browser question once, then needs a new offer', async () => {
    const event = fakePrompt('accepted')
    ;(window as { __orcaInstall?: unknown }).__orcaInstall = { event, installed: false }
    expect(await promptInstall(window)).toBe('accepted')
    expect(event.prompt).toHaveBeenCalledTimes(1)
    expect(readInstallEnvironment(window).hasPrompt).toBe(false)
    expect(await promptInstall(window)).toBe('unavailable')
  })

  it('counts the install as done after appinstalled', () => {
    ensureInstallCapture(window)
    window.dispatchEvent(new Event('appinstalled'))
    expect(readInstallEnvironment(window).installed).toBe(true)
  })

  it('reads the installed-app display mode and iOS standalone flag', () => {
    const matchMedia = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query === '(display-mode: standalone)',
      addEventListener() {},
      removeEventListener() {}
    })) as unknown as typeof window.matchMedia
    expect(readInstallEnvironment(window).standalone).toBe(true)
    window.matchMedia = matchMedia
    Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true })
    expect(readInstallEnvironment(window).standalone).toBe(true)
    delete (window.navigator as { standalone?: boolean }).standalone
  })
})
