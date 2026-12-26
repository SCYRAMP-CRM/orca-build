import { useSyncExternalStore } from 'react'
import { clearEntryBind } from './local-entry-bind'
import { clearStoredWebRuntimeEnvironment } from '../pairing/web-runtime-environment'

// Why: the page never holds a CRM credential. It only remembers that this browser signed in through the host's
// own CRM entry, so it asks who that is; the host answers with a name and initials.
export const OPEN_CRM_CONNECTION_EVENT = 'orca:open-crm-connection'
const HINT_KEY = 'orca-local-entry'
const CHECK_MS = 30_000

export type LocalEntryProfile = {
  displayName: string
  initials: string
  epoch: string
  storageScope: string
  photoUrl?: string
}

let profile: LocalEntryProfile | null = null
// True while this computer has the CRM screens switched on (its host answers /sam-crm/__status); the menu shows them then.
let crmScreens = false
// The host has answered the CRM screens question at least once (or this page started a while ago): until then the menu waits.
let crmScreensKnown = false
const startedAt = Date.now()
const DECIDE_MS = 8000
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

const hinted = (): boolean => {
  try {
    return window.localStorage.getItem(HINT_KEY) === '1'
  } catch {
    return false
  }
}

/** True once this browser has signed in through the host's CRM entry, before the host has answered who it is. */
export const localEntryExpected = hinted

/** True when the signed-in host serves the CRM's own screens (a plain page explains what is missing when they cannot open). */
export const localEntryCrmScreens = (): boolean => crmScreens

/** A signed-in host that has not yet said whether it serves the CRM screens (briefly, on a fresh load). */
export const localEntryCrmScreensPending = (): boolean =>
  hinted() && !crmScreensKnown && Date.now() - startedAt < DECIDE_MS

async function probeCrmScreens(): Promise<void> {
  let on = false
  const wasKnown = crmScreensKnown
  try {
    const response = await fetch('/sam-crm/__status', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { accept: 'application/json' }
    })
    on = response.ok
    crmScreensKnown = true
    void response.body?.cancel().catch(() => {})
  } catch {
    // The host is briefly unreachable: keep what the menu shows.
    return
  }
  if (on !== crmScreens || !wasKnown) {
    crmScreens = on
    listeners.forEach((listener) => listener())
  }
}

function setHint(): void {
  try {
    window.localStorage.setItem(HINT_KEY, '1')
  } catch {
    // A browser without storage just does not show the account button.
  }
}

/** The sign-in card worked. The account button may already be asking (and got "not signed in"): ask again now. */
export function rememberLocalEntrySignIn(): void {
  setHint()
  if (listeners.size > 0 && timer === null) {
    void check()
  }
}

/** The sign-in is over for this browser: forget its connection and show the one sign-in card. */
export function leaveLocalEntry(): void {
  forgetLocalEntry()
  window.location.reload()
}

function forgetLocalEntry(): void {
  try {
    window.localStorage.removeItem(HINT_KEY)
  } catch {
    // Nothing to forget.
  }
  profile = null
  crmScreens = false
  crmScreensKnown = false
  clearEntryBind()
  clearStoredWebRuntimeEnvironment()
}

async function check(): Promise<void> {
  timer = null
  if (listeners.size === 0) {
    return
  }
  // Without the hint this is the one first look: a host with no CRM entry answers 404 and nothing more happens.
  const known = hinted()
  try {
    const response = await fetch('/orca-auth/profile', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { accept: 'application/json' }
    })
    if (response.status === 401 && !known) {
      return
    }
    if (response.status === 401) {
      // The sign-in ended (sign-out, removal, expiry): back to the one sign-in card.
      forgetLocalEntry()
      window.location.reload()
      return
    }
    const body: unknown = response.ok ? await response.json() : null
    if (body && typeof body === 'object' && 'displayName' in body && 'initials' in body) {
      const next = body as LocalEntryProfile
      setHint()
      if (JSON.stringify(next) !== JSON.stringify(profile)) {
        profile = next
        listeners.forEach((listener) => listener())
      }
      await probeCrmScreens()
    }
  } catch {
    // The host is briefly unreachable: keep what is shown and ask again.
  }
  if (known || profile) {
    timer = setTimeout(() => void check(), CHECK_MS)
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    void check()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer) {
      clearTimeout(timer)
      timer = null
    }
  }
}

export function useLocalEntryProfile(): LocalEntryProfile | null {
  return useSyncExternalStore(
    subscribe,
    () => profile,
    () => null
  )
}

/** One sign-out for everything the sign-in opened: the host ends its devices and its CRM session. */
export async function signOutOfLocalEntry(): Promise<void> {
  try {
    await fetch('/orca-crm/sign-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      credentials: 'same-origin'
    })
  } finally {
    forgetLocalEntry()
    window.location.reload()
  }
}
