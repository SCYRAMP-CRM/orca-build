import { useSyncExternalStore } from 'react'
import { clearEntryBind } from './local-entry-bind'
import {
  clearStoredWebRuntimeEnvironment,
  readStoredWebRuntimeEnvironment
} from '../pairing/web-runtime-environment'

// Why: the page never holds a CRM credential. It only remembers that this browser signed in through the host's
// own CRM entry, so it asks who that is; the host answers with a name and initials.
export const OPEN_CRM_CONNECTION_EVENT = 'orca:open-crm-connection'
const HINT_KEY = 'orca-local-entry'
// Where the person was when the sign-in ended: only which screen was open over the page (never a note, name or credential).
// The address itself stays, because the page reloads on it. Good for 30 minutes.
const RETURN_KEY = 'orca-return-to'
const RETURN_MS = 30 * 60_000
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

let signingOut = false
let notesShown = false
/** The Notes screen tells whether it is open, so the sign-in that follows an ended one can open it again. */
export function markNotesShown(shown: boolean): void {
  notesShown = shown
}

function rememberReturn(): void {
  try {
    window.localStorage.setItem(RETURN_KEY, JSON.stringify({ at: Date.now(), notes: notesShown }))
  } catch {
    // Without storage the person lands on the same address, which is most of the way back.
  }
}

/** Forgets the way back (the screen it led to is open again, or the person went elsewhere). */
export function clearReturnTo(): void {
  try {
    window.localStorage.removeItem(RETURN_KEY)
  } catch {
    // Nothing to forget.
  }
}

/** The same as `takeReturnTo` but leaves it kept, so a page that is still settling after the sign-in can ask again. */
export function peekReturnTo(): { notes: boolean } | null {
  // Only once this browser is signed in again: before that the sign-in card is on top and nothing may open behind it.
  if (!hinted()) {
    return null
  }
  try {
    const raw = window.localStorage.getItem(RETURN_KEY)
    const value: unknown = raw ? JSON.parse(raw) : null
    if (
      value &&
      typeof value === 'object' &&
      'at' in value &&
      typeof value.at === 'number' &&
      Date.now() - value.at < RETURN_MS
    ) {
      return { notes: 'notes' in value && value.notes === true }
    }
  } catch {
    // Nothing usable was kept.
  }
  return null
}

/** Once, after a sign-in that followed an ended one: what was open. Null when nothing is to be restored. */
export function takeReturnTo(): { notes: boolean } | null {
  const found = peekReturnTo()
  if (found) {
    clearReturnTo()
  }
  return found
}

/**
 * A screen got "sign in" from this host although the page believed it was signed in (the CRM ended the sign-in, or the host no
 * longer holds it). Back to the one sign-in card, with the way back remembered. False when this page is not under the
 * host's own sign-in: the caller then has its own way (an older host).
 */
export function endLocalEntrySession(): boolean {
  if (!hinted() && profile === null) {
    return false
  }
  if (signingOut) {
    // A sign-out is already under way (chosen by the person, or this very call): it ends the session itself.
    return true
  }
  signingOut = true
  rememberReturn()
  // The CRM no longer stands behind this sign-in, but the host may not have noticed yet (it looks once a minute). Tell it now, so the
  // device it gave this browser ends with the sign-in and the page does not sit between the two. Then back to the one sign-in card.
  void fetch('/orca-crm/sign-out', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(5000)
  })
    .catch(() => {})
    .finally(() => {
      forgetLocalEntry()
      window.location.reload()
    })
  return true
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
export const ENTRY_SIGNED_IN_EVENT = 'orca:entry-signed-in'

export function rememberLocalEntrySignIn(): void {
  setHint()
  window.dispatchEvent(new Event(ENTRY_SIGNED_IN_EVENT))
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

/** The host keeps this sign-in but does not use it while it cannot reach the CRM (only a held sign-in answers so). */
async function isHeld(response: Response): Promise<boolean> {
  if (response.status !== 503) {
    return false
  }
  const body: unknown = await response.json().catch(() => null)
  return !!body && typeof body === 'object' && 'code' in body && body.code === 'crm_unavailable'
}

/** Drops only the connection the host stopped: the sign-in stays, and the page waits for the CRM with it. */
function reconnectWithSameSignIn(): void {
  clearStoredWebRuntimeEnvironment()
  window.location.reload()
}

/** The host removed this browser's device: a held sign-in is kept, an ended one leads to the one sign-in card. */
export async function leaveRemovedDevice(): Promise<void> {
  try {
    const response = await fetch('/orca-auth/profile', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(5000)
    })
    if (await isHeld(response)) {
      reconnectWithSameSignIn()
      return
    }
  } catch {
    // No answer: as before, back to the sign-in card.
  }
  leaveLocalEntry()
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
      rememberReturn()
      forgetLocalEntry()
      window.location.reload()
      return
    }
    // Only while a connection is still stored, so a page already waiting does not reload again.
    if (known && readStoredWebRuntimeEnvironment() && (await isHeld(response))) {
      reconnectWithSameSignIn()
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

// Asked before a sign-out the person chose: false when something needs their say first (Notes changes the CRM has not received).
let signOutGuard: (() => Promise<boolean>) | null = null
export function setSignOutGuard(guard: (() => Promise<boolean>) | null): void {
  signOutGuard = guard
}

/** One sign-out for everything the sign-in opened: the host ends its devices and its CRM session. */
export async function signOutOfLocalEntry(force = false): Promise<void> {
  signingOut = true
  if (!force && signOutGuard && !(await signOutGuard())) {
    signingOut = false
    return
  }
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
