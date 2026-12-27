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
// What the host said about its CRM screens (/sam-crm/__status): 'on' (open for this browser), 'sign-in' (switched on, but this
// browser has no CRM sign-in), 'off' (this host does not serve them), 'unknown' (not asked yet, or not answered).
export type CrmScreensState = 'unknown' | 'on' | 'sign-in' | 'off'
let crmState: CrmScreensState = 'unknown'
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
export const localEntryCrmScreens = (): boolean => crmState === 'on'

/** The host serves the CRM screens but this browser has no CRM sign-in for them: the CRM page asks for the sign-in. */
export const localEntryCrmNeedsSignIn = (): boolean => crmState === 'sign-in'

/** A signed-in host that has not yet said whether it serves the CRM screens (briefly, on a fresh load). */
export const localEntryCrmScreensPending = (): boolean =>
  hinted() && crmState === 'unknown' && Date.now() - startedAt < DECIDE_MS

function setCrmState(next: CrmScreensState): void {
  if (next !== crmState) {
    crmState = next
    listeners.forEach((listener) => listener())
  }
}

async function probeCrmScreens(): Promise<void> {
  let next: CrmScreensState
  try {
    const response = await fetch('/sam-crm/__status', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { accept: 'application/json' }
    })
    if (response.ok) {
      next = 'on'
      void response.body?.cancel().catch(() => {})
    } else if (response.status === 401) {
      // A host with the screens switched on answers a signed-out browser with this code; a host without them never does.
      const body: unknown = await response.json().catch(() => null)
      next =
        body && typeof body === 'object' && 'code' in body && body.code === 'sign_in_required'
          ? 'sign-in'
          : 'off'
    } else {
      next = 'off'
    }
  } catch {
    // The host is briefly unreachable: keep what the menu shows.
    return
  }
  setCrmState(next)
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
  crmState = 'unknown'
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
      // Not signed in here. A host with the CRM screens on still says so, so the CRM page can ask for the sign-in
      // instead of showing the old page.
      await probeCrmScreens()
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
    } else if (!response.ok && response.status !== 401) {
      // No CRM entry on this host (or it is switched off): it has no CRM screens either.
      setCrmState('off')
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

/** What the host said about its CRM screens; redraws the page when it changes. */
export function useLocalEntryCrmScreens(): CrmScreensState {
  return useSyncExternalStore(
    subscribe,
    () => crmState,
    () => 'unknown'
  )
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
