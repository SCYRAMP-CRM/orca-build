import { useSyncExternalStore } from 'react'

// Why: on a phone the web client can be installed and then opens like an app. Chrome (Android) offers the install through
// `beforeinstallprompt`, which can fire before this code has loaded, so web-index.html keeps the event on
// `window.__orcaInstall` from its first line. iPhone and iPad have no such event: the person adds the page from the Share sheet.

export type InstallPromptChoice = { outcome: 'accepted' | 'dismissed'; platform?: string }
export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<InstallPromptChoice>
}
type InstallSlot = { event: BeforeInstallPromptEvent | null; installed: boolean }
type InstallWindow = Window & { __orcaInstall?: InstallSlot; navigator: Navigator }

export const INSTALL_CHANGE_EVENT = 'orca:install-change'

/**
 * What the person is shown for installing:
 * - `hidden`: nothing (already installed or opened as the installed app, or Orca's own Android app)
 * - `prompt`: a button that opens the browser's own install question
 * - `ios-steps`: a button that shows the Share, Add to Home Screen steps
 * - `insecure`: one sentence, a plain http address cannot be installed
 * - `not-offered`: one sentence, this Chrome-type browser has not offered the install (yet)
 * - `unsupported`: one sentence, this browser has no install
 */
export type InstallState =
  | 'hidden'
  | 'prompt'
  | 'ios-steps'
  | 'insecure'
  | 'not-offered'
  | 'unsupported'

export type InstallEnvironment = {
  /** Opened as the installed app (display mode standalone, fullscreen or minimal-ui, or iOS's own flag). */
  standalone: boolean
  /** The browser told us the install just happened. */
  installed: boolean
  /** Inside Orca's own Android app, where installing a web app makes no sense. */
  inNativeApp: boolean
  secureContext: boolean
  hasPrompt: boolean
  ios: boolean
  chromium: boolean
}

/** The rule on plain values, so every state can be tested without a browser. */
export function resolveInstallState(env: InstallEnvironment): InstallState {
  if (env.standalone || env.installed || env.inNativeApp) {
    return 'hidden'
  }
  if (env.ios) {
    return 'ios-steps'
  }
  if (env.hasPrompt) {
    return 'prompt'
  }
  if (!env.secureContext) {
    return 'insecure'
  }
  return env.chromium ? 'not-offered' : 'unsupported'
}

export function isIosDevice(userAgent: string, platform: string, maxTouchPoints: number): boolean {
  // An iPad in "desktop site" mode says it is a Mac; only a Mac with a touch screen is an iPad.
  return /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)
}

export function isChromiumBrowser(userAgent: string): boolean {
  return /(?:Chrome|Chromium|EdgA|Edg|SamsungBrowser)\//.test(userAgent)
}

const STANDALONE_QUERIES = [
  '(display-mode: standalone)',
  '(display-mode: fullscreen)',
  '(display-mode: minimal-ui)'
]

function slotOf(win: InstallWindow): InstallSlot {
  win.__orcaInstall ??= { event: null, installed: false }
  return win.__orcaInstall
}

/** Starts listening if web-index.html's first-line script is not there (tests, the desktop shell); harmless when it is. */
let captureStarted = false
export function ensureInstallCapture(win: InstallWindow = window as InstallWindow): void {
  slotOf(win)
  if (captureStarted) {
    return
  }
  captureStarted = true
  win.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    slotOf(win).event = event as BeforeInstallPromptEvent
    win.dispatchEvent(new Event(INSTALL_CHANGE_EVENT))
  })
  win.addEventListener('appinstalled', () => {
    const slot = slotOf(win)
    slot.event = null
    slot.installed = true
    win.dispatchEvent(new Event(INSTALL_CHANGE_EVENT))
  })
}

export function readInstallEnvironment(
  win: InstallWindow = window as InstallWindow
): InstallEnvironment {
  const nav = win.navigator
  const slot = slotOf(win)
  const injected = (win as Window & { __orcaWebViewInjected?: boolean }).__orcaWebViewInjected
  return {
    standalone:
      STANDALONE_QUERIES.some((query) => win.matchMedia?.(query).matches === true) ||
      (nav as Navigator & { standalone?: boolean }).standalone === true,
    installed: slot.installed,
    inNativeApp: injected === true,
    secureContext: win.isSecureContext === true,
    hasPrompt: slot.event !== null,
    ios: isIosDevice(nav.userAgent, nav.platform, nav.maxTouchPoints ?? 0),
    chromium: isChromiumBrowser(nav.userAgent)
  }
}

function subscribe(onChange: () => void): () => void {
  ensureInstallCapture()
  const lists = STANDALONE_QUERIES.map((query) => window.matchMedia?.(query))
  window.addEventListener(INSTALL_CHANGE_EVENT, onChange)
  for (const list of lists) {
    list?.addEventListener?.('change', onChange)
  }
  return () => {
    window.removeEventListener(INSTALL_CHANGE_EVENT, onChange)
    for (const list of lists) {
      list?.removeEventListener?.('change', onChange)
    }
  }
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(
    subscribe,
    () => resolveInstallState(readInstallEnvironment()),
    () => 'hidden'
  )
}

/** Opens the browser's own install question. The event works once; after it the state is re-read. */
export async function promptInstall(
  win: InstallWindow = window as InstallWindow
): Promise<InstallPromptChoice['outcome'] | 'unavailable'> {
  const slot = slotOf(win)
  const event = slot.event
  if (!event) {
    return 'unavailable'
  }
  slot.event = null
  win.dispatchEvent(new Event(INSTALL_CHANGE_EVENT))
  try {
    await event.prompt()
    return (await event.userChoice).outcome
  } catch {
    return 'unavailable'
  }
}
