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
