// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// What the host says to a browser: who is signed in (/orca-auth/profile) and whether the CRM screens are on (/sam-crm/__status).
const profile = JSON.stringify({
  displayName: 'Amy Tester',
  initials: 'AT',
  epoch: 'e',
  storageScope: 's'
})
type Host = 'on' | 'sign-in' | 'none'
const calls: string[] = []

function stubHost(host: Host): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = String(input)
      calls.push(url)
      if (url.includes('/orca-auth/profile')) {
        return host === 'on'
          ? new Response(profile, { status: 200 })
          : new Response('{}', { status: host === 'none' ? 404 : 401 })
      }
      if (url.includes('/sam-crm/__status')) {
        return host === 'on'
          ? new Response(JSON.stringify({ ready: true }), { status: 200 })
          : new Response(JSON.stringify({ error: 'x', code: 'sign_in_required' }), { status: 401 })
      }
      // The Build button and the rest of the page ask too: they wait.
      return new Promise<Response>(() => {})
    })
  )
}

async function openOrca(search = ''): Promise<void> {
  window.history.replaceState(null, '', `/orca${search}`)
  const { WebRouteShell } = await import('./WebRouteShell')
  render(<WebRouteShell orca={<div data-testid="chat">orca workspace</div>} />)
}

async function findGoals(): Promise<HTMLElement> {
  return waitFor(() => {
    const found = document.querySelector<HTMLElement>('[data-web-goals]')
    expect(found).not.toBeNull()
    return found as HTMLElement
  })
}

// The first test pays for loading the whole page.
describe('the Goals button', { timeout: 300_000 }, () => {
  beforeEach(() => {
    vi.resetModules()
    window.localStorage.clear()
    calls.length = 0
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('opens the CRM Goals page, keeps the chat behind it and returns to it when pressed again', async () => {
    stubHost('on')
    window.localStorage.setItem('orca-local-entry', '1')
    await openOrca()
    const goals = await findGoals()
    expect(goals.getAttribute('aria-pressed')).toBe('false')
    expect(calls.filter((c) => c.includes('/sam-crm/') && !c.includes('__status'))).toEqual([])
    const chat = screen.getByTestId('chat')
    fireEvent.click(goals)
    await waitFor(() =>
      expect(document.querySelector('iframe')?.getAttribute('src')).toBe('/sam-crm/goals')
    )
    expect(new URLSearchParams(window.location.search).get('path')).toBe('/goals')
    expect(goals.getAttribute('aria-pressed')).toBe('true')
    // The same chat element is still in the page, hidden and inert behind the CRM.
    expect(screen.getByTestId('chat')).toBe(chat)
    const back = vi.spyOn(window.history, 'back')
    fireEvent.click(goals)
    expect(back).toHaveBeenCalled()
  })

  it('moves CRM screens that are open on another page to Goals without a new history entry', async () => {
    stubHost('on')
    window.localStorage.setItem('orca-local-entry', '1')
    window.history.replaceState(null, '', '/?page=crm&path=%2Fprojects')
    const { WebRouteShell } = await import('./WebRouteShell')
    render(<WebRouteShell orca={<div>orca workspace</div>} />)
    const goals = await findGoals()
    await waitFor(() => expect(document.querySelector('iframe')).not.toBeNull())
    expect(goals.getAttribute('aria-pressed')).toBe('false')
    const length = window.history.length
    await act(async () => {
      fireEvent.click(goals)
    })
    expect(new URLSearchParams(window.location.search).get('path')).toBe('/goals')
    expect(window.history.length).toBe(length)
    expect(goals.getAttribute('aria-pressed')).toBe('true')
  })

  it('shows the sign-in card first when this browser has no CRM sign-in, with Goals as where it goes next', async () => {
    stubHost('sign-in')
    await openOrca()
    const goals = await findGoals()
    fireEvent.click(goals)
    expect(await screen.findByText('Sign in with your CRM account')).toBeTruthy()
    expect(new URLSearchParams(window.location.search).get('path')).toBe('/goals')
    expect(document.querySelector('iframe')).toBeNull()
  })

  it('is not drawn on a host without the CRM screens', async () => {
    stubHost('none')
    await openOrca()
    await screen.findByLabelText('Search pages')
    await new Promise((r) => setTimeout(r, 300))
    expect(document.querySelector('[data-web-goals]')).toBeNull()
  })

  it('leaves the account button last in the bar, after Build', async () => {
    stubHost('on')
    window.localStorage.setItem('orca-local-entry', '1')
    await openOrca()
    const account = await screen.findByLabelText('Signed in as Amy Tester')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const controls = nav.querySelectorAll('button, a')
    expect(controls.item(controls.length - 1)).toBe(account)
    expect(account.textContent).toBe('AT')
  })
})
