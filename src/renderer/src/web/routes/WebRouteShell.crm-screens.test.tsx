// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// What the host says to a browser: who is signed in (/orca-auth/profile) and whether the CRM screens are on (/sam-crm/__status).
type Host = { profile: Response; status: Response }
const signedOut = (): Host => ({
  profile: new Response('{}', { status: 401 }),
  status: new Response(
    JSON.stringify({ error: 'Sign in to Orca first.', code: 'sign_in_required' }),
    {
      status: 401
    }
  )
})

function stubHost(answer: () => Host): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = String(input)
      if (url.includes('/orca-auth/profile')) {
        return answer().profile
      }
      if (url.includes('/sam-crm/__status')) {
        return answer().status
      }
      // The Build button and the rest of the page ask too: they wait.
      return new Promise<Response>(() => {})
    })
  )
}

async function openCrmPage(): Promise<void> {
  window.history.replaceState(null, '', '/?page=crm')
  const { WebRouteShell } = await import('./WebRouteShell')
  render(<WebRouteShell orca={<div>orca workspace</div>} />)
}

describe('the CRM page on a host that serves the CRM screens', () => {
  beforeEach(() => {
    vi.resetModules()
    window.localStorage.clear()
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('asks a browser with no CRM sign-in to sign in, and never shows the old CRM page', async () => {
    stubHost(signedOut)
    await openCrmPage()
    expect(await screen.findByText('Sign in with your CRM account')).toBeTruthy()
    expect(screen.queryByText(/Manage provider connections/)).toBeNull()
    expect(document.querySelector('iframe')).toBeNull()
  })

  it('shows the CRM screens once the host says they are open for this browser', async () => {
    let signedIn = false
    stubHost(() =>
      signedIn
        ? {
            profile: new Response(
              JSON.stringify({
                displayName: 'Amy Tester',
                initials: 'AT',
                epoch: 'e',
                storageScope: 's'
              }),
              { status: 200 }
            ),
            status: new Response(JSON.stringify({ ready: true }), { status: 200 })
          }
        : signedOut()
    )
    await openCrmPage()
    await screen.findByText('Sign in with your CRM account')
    signedIn = true
    const profile = await import('../direct-entry/local-entry-profile')
    await act(async () => {
      profile.rememberLocalEntrySignIn()
    })
    await waitFor(() =>
      expect(document.querySelector('iframe')?.getAttribute('src')).toContain('/sam-crm/')
    )
    expect(screen.queryByText(/Manage provider connections/)).toBeNull()
    expect(screen.queryByText('Sign in with your CRM account')).toBeNull()
  })

  it('shows a plain page, not the old one, when the screens are on but not ready', async () => {
    stubHost(() => ({
      profile: new Response(
        JSON.stringify({
          displayName: 'Amy Tester',
          initials: 'AT',
          epoch: 'e',
          storageScope: 's'
        }),
        { status: 200 }
      ),
      status: new Response(JSON.stringify({ ready: false, message: 'not installed' }), {
        status: 200
      })
    }))
    window.localStorage.setItem('orca-local-entry', '1')
    await openCrmPage()
    await waitFor(() => expect(document.querySelector('iframe')).not.toBeNull())
    expect(screen.queryByText(/Manage provider connections/)).toBeNull()
  })
})

describe('the CRM page on a host without CRM screens', () => {
  beforeEach(() => {
    vi.resetModules()
    window.localStorage.clear()
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('keeps the old CRM page when the host has no CRM entry at all', async () => {
    stubHost(() => ({
      profile: new Response('', { status: 404 }),
      status: new Response('', { status: 404 })
    }))
    await openCrmPage()
    expect(await screen.findByText(/Manage provider connections/)).toBeTruthy()
    expect(screen.queryByText('Sign in with your CRM account')).toBeNull()
  })

  it('keeps the old CRM page when the screens are switched off (a 401 with no sign-in code)', async () => {
    stubHost(() => ({
      profile: new Response('{}', { status: 401 }),
      status: new Response(JSON.stringify({ error: 'nope' }), { status: 401 })
    }))
    await openCrmPage()
    expect(await screen.findByText(/Manage provider connections/)).toBeTruthy()
    expect(screen.queryByText('Sign in with your CRM account')).toBeNull()
  })
})
