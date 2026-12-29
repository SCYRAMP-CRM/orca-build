// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AccountsPage from './AccountsPage'

// Made-up values only. The server is a stand-in answering the page's routes.
const SECRET_NAME_VALUE = 'zz-made-up-secret-value-9'
const codebase = {
  id: 'cb1',
  name: 'Sample shop',
  repoUrl: 'https://example.test/org/sample',
  repoHidden: false,
  localPath: null,
  note: null,
  noteHidden: false,
  stack: 'TypeScript',
  owner: 'Sample Owner',
  services: [],
  hasEnv: true,
  envCount: 2,
  retired: false,
  updatedAt: '2026-12-01T10:00:00.000Z',
  details: [],
  platforms: []
}
const tabs = {
  codebaseId: 'cb1',
  sections: { be: '', fe: '', deployment: '', database: '' },
  links: [],
  subsets: [
    {
      id: 's1',
      name: 'Dev',
      vars: [
        { id: 'v1', name: 'PORT', secret: false, value: '4000' },
        { id: 'v2', name: 'API_TOKEN', secret: true, value: null }
      ]
    }
  ],
  keyOk: true
}

let calls: { url: string; method: string; body?: string }[]
let status: Record<string, unknown>
function serve(): void {
  calls = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body as string | undefined })
      const json = (b: unknown, s = 200) =>
        new Response(JSON.stringify(b), {
          status: s,
          headers: { 'content-type': 'application/json' }
        })
      if (url === '/orca-accounts/status') return json(status)
      if (url === '/orca-accounts/codebases')
        return json({ connected: true, codebases: [codebase] })
      if (url.startsWith('/orca-accounts/codebases/cb1/tabs')) return json(tabs)
      if (url === '/orca-accounts/vars/v2/reveal') return json({ value: SECRET_NAME_VALUE })
      if (url === '/orca-accounts/subsets/s1/reveal')
        return json({ values: { v1: '4000', v2: SECRET_NAME_VALUE }, unreadable: [] })
      return json({ error: 'not here' }, 404)
    })
  )
}

const page = (): string => document.body.innerHTML + document.body.textContent
const ready = {
  role: 'owner',
  ownerName: 'Sample Owner',
  giftsOn: false,
  state: 'ready',
  codebases: 1,
  personIdTyped: false
}

beforeEach(() => {
  window.history.replaceState(null, '', '/accounts?tab=codebases')
  localStorage.clear()
  status = ready
  serve()
  if (!window.matchMedia) {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {}
    }))
  }
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('the Accounts page', () => {
  it('opens on its tabs, in the original order, for the owner', async () => {
    window.history.replaceState(null, '', '/accounts')
    render(<AccountsPage />)
    const tabsList = await screen.findByRole('tablist', { name: 'Accounts' })
    expect(Array.from(tabsList.querySelectorAll('[role=tab]')).map((t) => t.textContent)).toEqual([
      'Email',
      'Accounts',
      'Codebases',
      'Databases'
    ])
    expect(screen.getByRole('heading', { name: 'Accounts', level: 1 })).toBeTruthy()
  })

  it('keeps the tab in the address', async () => {
    window.history.replaceState(null, '', '/accounts')
    render(<AccountsPage />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Databases' }))
    await waitFor(() => expect(window.location.search).toBe('?tab=databases'))
  })

  it('says it is for the owner only to anyone else, and shows nothing', async () => {
    status = { role: 'none', guestSignIn: false }
    render(<AccountsPage />)
    expect(await screen.findByText('Only for the owner')).toBeTruthy()
    expect(screen.queryByRole('tablist')).toBeNull()
  })

  it('asks for the sign-in with the one sign-in card of the host', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ code: 'sign_in_required' }), { status: 401 }))
    )
    render(<AccountsPage signIn={() => <p>the host sign-in card</p>} />)
    expect(await screen.findByText('the host sign-in card')).toBeTruthy()
  })

  it('shows the first-use connection form while nothing is connected, and sends nothing before Connect', async () => {
    status = { role: 'owner', ownerName: 'Sample Owner', giftsOn: false, state: 'no-connection' }
    render(<AccountsPage />)
    expect(await screen.findByText('Not connected to the new database yet')).toBeTruthy()
    expect((screen.getByLabelText('Password') as HTMLInputElement).type).toBe('password')
    expect(calls.map((c) => c.url)).toEqual(['/orca-accounts/status'])
  })

  it.each([
    ['connection-problem', "Can't reach the new database"],
    ['tables-missing', 'The records tables are not in the new database yet'],
    ['key-missing', 'This computer has no key for the new database'],
    ['key-mismatch', 'The key here does not open the new database']
  ])('has a screen for %s', async (state, title) => {
    status = {
      role: 'owner',
      ownerName: 'Sample Owner',
      giftsOn: false,
      state,
      problem: 'unreachable'
    }
    render(<AccountsPage />)
    expect(await screen.findByText(title)).toBeTruthy()
  })

  it('the form forgets what was typed once it is sent', async () => {
    status = { role: 'owner', ownerName: 'Sample Owner', giftsOn: false, state: 'no-connection' }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, method: init?.method ?? 'GET', body: init?.body as string | undefined })
        if (url === '/orca-accounts/status')
          return new Response(JSON.stringify(status), { status: 200 })
        return new Response(JSON.stringify({ state: 'tables-missing' }), { status: 200 })
      })
    )
    render(<AccountsPage />)
    const set = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(new RegExp(label)), { target: { value } })
    await screen.findByText('Connect the new database')
    set('Server name', 'db.example.test')
    set('Database', 'records')
    set('User', 'reader')
    set('^Password', 'made-up-password')
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() =>
      expect(calls.some((c) => c.url === '/orca-accounts/connection' && c.method === 'POST')).toBe(
        true
      )
    )
    expect((screen.getByLabelText(/^Password/) as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Server name') as HTMLInputElement).value).toBe('')
  })
})

describe('an ENV value on the Env tab', () => {
  async function openEnv(): Promise<void> {
    render(<AccountsPage />)
    fireEvent.click(
      await screen
        .findAllByRole('button', { name: /Sample shop/ }, { timeout: 8000 })
        .then((b) => b[0])
    )
    fireEvent.click(await screen.findByRole('tab', { name: 'Env' }))
    await screen.findByText('API_TOKEN', {}, { timeout: 8000 })
  }

  it('is not in the page, and not asked for, until Show', async () => {
    await openEnv()
    expect(page()).not.toContain(SECRET_NAME_VALUE)
    expect(calls.some((c) => c.url.includes('/reveal'))).toBe(false)
    expect(window.location.href).not.toContain(SECRET_NAME_VALUE)
    expect(JSON.stringify({ ...localStorage })).not.toContain(SECRET_NAME_VALUE)
  })

  it('shows after Show and hides again on Hide, and is never in an address or in storage', async () => {
    await openEnv()
    const shows = await screen.findAllByRole('button', { name: /^Show/ })
    const one = shows.find((b) => /API_TOKEN/.test(b.getAttribute('aria-label') ?? ''))
    expect(one).toBeTruthy()
    // A click that a script made is not a person's: it reads nothing.
    await act(async () => {
      fireEvent.click(one!)
    })
    expect(calls.some((c) => c.url.includes('/reveal'))).toBe(false)
    expect(page()).not.toContain(SECRET_NAME_VALUE)
    // A person's own tap (the test marks its events as trusted) does.
    const trusted = Object.getOwnPropertyDescriptor(Event.prototype, 'isTrusted')
    Object.defineProperty(Event.prototype, 'isTrusted', { configurable: true, get: () => true })
    await act(async () => {
      fireEvent.click(one!)
    })
    await waitFor(() => expect(page()).toContain(SECRET_NAME_VALUE))
    const asked = calls.filter((c) => c.url.includes('/reveal'))
    expect(asked).toHaveLength(1)
    expect(asked[0].method).toBe('POST')
    expect(asked[0].url).toBe('/orca-accounts/vars/v2/reveal')
    expect(window.location.href).not.toContain(SECRET_NAME_VALUE)
    expect(JSON.stringify({ ...localStorage })).not.toContain(SECRET_NAME_VALUE)
    fireEvent.click(await screen.findByRole('button', { name: /^Hide/ }))
    await waitFor(() => expect(page()).not.toContain(SECRET_NAME_VALUE))
    if (trusted) Object.defineProperty(Event.prototype, 'isTrusted', trusted)
  })
})
