// @vitest-environment happy-dom
import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

beforeEach(() => {
  vi.resetModules()
  window.localStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

it('shows the account right after the sign-in card worked, without a reload', async () => {
  let signedIn = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      if (String(input).includes('/orca-auth/profile')) {
        return signedIn
          ? new Response(
              JSON.stringify({
                displayName: 'Amy Tester',
                initials: 'AT',
                epoch: 'e',
                storageScope: 's'
              }),
              { status: 200 }
            )
          : new Response('{}', { status: 401 })
      }
      return new Response('{}', { status: 404 })
    })
  )
  const profile = await import('./local-entry-profile')
  const view = renderHook(() => profile.useLocalEntryProfile())
  // The first look, before any sign-in: not signed in, nothing more is asked.
  await waitFor(() => expect(fetch).toHaveBeenCalled())
  expect(view.result.current).toBeNull()
  signedIn = true
  profile.rememberLocalEntrySignIn()
  await waitFor(() => expect(view.result.current?.initials).toBe('AT'))
})

it('goes back to the one sign-in when a screen is told to sign in, and remembers that Notes was open (once, for 30 minutes)', async () => {
  const reload = vi.fn()
  vi.stubGlobal('location', { ...window.location, reload })
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      calls.push(String(input))
      return new Response('{}', { status: 200 })
    })
  )
  const profile = await import('./local-entry-profile')
  // A page that is not under the host's own sign-in does nothing: its screen keeps its own way.
  expect(profile.endLocalEntrySession()).toBe(false)
  expect(reload).not.toHaveBeenCalled()
  window.localStorage.setItem('orca-local-entry', '1')
  profile.markNotesShown(true)
  expect(profile.endLocalEntrySession()).toBe(true)
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
  // The host was told, so the device it gave this browser ends with the sign-in.
  expect(calls).toEqual(['/orca-crm/sign-out'])
  // The hint and the second value are gone (the one sign-in card shows); only the way back is kept, and nothing secret in it.
  expect(window.localStorage.getItem('orca-local-entry')).toBeNull()
  expect(window.localStorage.getItem('orca-return-to')).not.toMatch(/token|password|cookie/i)
  // Nothing opens behind the sign-in card: the way back is handed out only once this browser has signed in again.
  expect(profile.takeReturnTo()).toBeNull()
  window.localStorage.setItem('orca-local-entry', '1')
  expect(profile.takeReturnTo()).toEqual({ notes: true })
  expect(profile.takeReturnTo()).toBeNull()
  // Too old to count.
  window.localStorage.setItem(
    'orca-return-to',
    JSON.stringify({ at: Date.now() - 31 * 60_000, notes: true })
  )
  expect(profile.takeReturnTo()).toBeNull()
})

it('does not cut a sign-out short while it is being made', async () => {
  const reload = vi.fn()
  vi.stubGlobal('location', { ...window.location, reload })
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      calls.push(String(input))
      return new Response('{}', { status: 200 })
    })
  )
  const profile = await import('./local-entry-profile')
  window.localStorage.setItem('orca-local-entry', '1')
  // Something needs the person's say first (changes not sent): no sign-out call is made, and the page stays.
  profile.setSignOutGuard(async () => false)
  await profile.signOutOfLocalEntry()
  expect(calls.filter((url) => url.includes('/orca-crm/sign-out'))).toEqual([])
  expect(reload).not.toHaveBeenCalled()
  // The guard is satisfied: one sign-out call, and while it runs a screen's "sign in" answer does not reload the page early.
  profile.setSignOutGuard(async () => {
    // Counted as handled, but nothing is done: the sign-out call below ends the session itself.
    expect(profile.endLocalEntrySession()).toBe(true)
    expect(reload).not.toHaveBeenCalled()
    return true
  })
  const going = profile.signOutOfLocalEntry()
  await going
  expect(calls.filter((url) => url.includes('/orca-crm/sign-out'))).toHaveLength(1)
  expect(reload).toHaveBeenCalledTimes(1)
})
