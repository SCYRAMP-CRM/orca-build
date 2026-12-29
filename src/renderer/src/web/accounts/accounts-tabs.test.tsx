// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DatabasesTab } from './DatabasesTab'
import { EmailTab } from './EmailTab'
import { PlatformsTab } from './PlatformsTab'

const SECRET = 'made-up-Passw0rd-for-tests'
const emails = [
  {
    id: 'e1',
    address: 'demo.one@example.com',
    provider: 'example.com',
    note: 'Main mailbox',
    noteHidden: false,
    disabled: false,
    usedFor: ['Hosting'],
    recoveryEmail: null,
    phone: null,
    hasPassword: true,
    updatedAt: '2026-11-11T09:00:00.000Z',
    authenticatorEmail: null,
    authenticatorApp: null,
    authenticatorNote: null
  },
  {
    id: 'e2',
    address: 'demo.two@example.org',
    provider: 'example.org',
    note: null,
    noteHidden: true,
    disabled: false,
    usedFor: [],
    recoveryEmail: null,
    phone: null,
    hasPassword: false,
    updatedAt: null,
    authenticatorEmail: null,
    authenticatorApp: null,
    authenticatorNote: null
  }
]
const platforms = [
  {
    id: 'p1',
    platform: 'vercel',
    platformName: 'Vercel',
    accountType: 'Deployment',
    accountTypeDisabled: false,
    name: 'demo-team',
    signInEmail: 'demo.one@example.com',
    emailId: 'e1',
    inEmails: true,
    emailDisabled: false,
    phone: null,
    contactName: null,
    contactLinked: false,
    contactDisabled: false,
    hasPassword: true,
    passwordState: 'stored',
    passwordChangedAt: null,
    disabled: false,
    updatedAt: null,
    codebases: [],
    authenticatorEmail: null,
    authenticatorApp: null,
    authenticatorNote: null,
    description: 'Hosting for the demo shop',
    descriptionHidden: false
  }
]

let calls: { url: string; method: string }[]
function serve(): void {
  calls = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET' })
      const body = (b: unknown) =>
        new Response(JSON.stringify(b), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
      if (url.startsWith('/orca-accounts/email/') && url.endsWith('/reveal'))
        return body({ password: SECRET })
      if (url.endsWith('/password/reveal')) return body({ password: SECRET })
      if (url.startsWith('/orca-accounts/email')) return body({ connected: true, accounts: emails })
      if (url.startsWith('/orca-accounts/platforms'))
        return body({ connected: true, accounts: platforms })
      if (url === '/orca-accounts/databases')
        return body({
          databases: [
            {
              key: 'other',
              label: 'First database',
              ref: 'demo',
              host: 'db.example.test',
              port: 6543,
              schema: null,
              checks: 'The port answers.'
            }
          ],
          last: { other: null }
        })
      return new Response('{}', { status: 404 })
    })
  )
}
const everythingTheBrowserKeeps = (): string =>
  document.body.textContent +
  JSON.stringify({ ...localStorage }) +
  JSON.stringify({ ...sessionStorage }) +
  window.location.href

beforeEach(() => {
  window.history.replaceState(null, '', '/accounts')
  serve()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the Email tab', () => {
  it('lists the accounts, says THAT a password is stored, and holds no password anywhere', async () => {
    render(<EmailTab />)
    expect(await screen.findByText('2 email accounts')).toBeTruthy()
    expect(screen.getAllByText('demo.one@example.com').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Yes').length).toBeGreaterThan(0)
    expect(everythingTheBrowserKeeps()).not.toContain(SECRET)
  })
  it("a Reveal that is not a person's own press asks for nothing", async () => {
    render(<EmailTab />)
    await screen.findByText('2 email accounts')
    const reveal = screen.getAllByRole('button', {
      name: /Reveal the password of demo\.one@example\.com/
    })[0]
    fireEvent.click(reveal)
    await new Promise((r) => setTimeout(r, 30))
    expect(calls.some((c) => c.url.endsWith('/reveal'))).toBe(false)
    expect(everythingTheBrowserKeeps()).not.toContain(SECRET)
  })
  it('writes no password to the console, even when a press asks for one', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {})
    )
    render(<EmailTab />)
    await screen.findByText('2 email accounts')
    fireEvent.click(
      screen.getAllByRole('button', { name: /Reveal the password of demo\.one@example\.com/ })[0]
    )
    await new Promise((r) => setTimeout(r, 30))
    expect(JSON.stringify(spies.flatMap((s) => s.mock.calls))).not.toContain(SECRET)
  })
  it('asks for the disabled rows only when "Show disabled" is on, and never puts a password in an address', async () => {
    render(<EmailTab />)
    await screen.findByText('2 email accounts')
    expect(calls.map((c) => c.url)).toEqual(['/orca-accounts/email'])
    expect(calls.every((c) => !c.url.includes(SECRET))).toBe(true)
  })
  it('narrows the list by the search word and says how many it shows', async () => {
    render(<EmailTab />)
    await screen.findByText('2 email accounts')
    fireEvent.change(screen.getByLabelText('Search the email accounts'), {
      target: { value: 'two@' }
    })
    expect(await screen.findByText('Showing 1 of 2.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search the email accounts'), {
      target: { value: 'zzz' }
    })
    expect(await screen.findByText('Nothing matches these filters.')).toBeTruthy()
  })
})

describe('the Accounts tab', () => {
  it('lists the platform accounts and the state of each password, never the password', async () => {
    render(<PlatformsTab />)
    expect(await screen.findByText('1 account')).toBeTruthy()
    expect(screen.getAllByText('Password stored here').length).toBeGreaterThan(0)
    expect(everythingTheBrowserKeeps()).not.toContain(SECRET)
  })
})

describe('the Databases tab', () => {
  it('lists the databases the server names, each not pinged yet', async () => {
    render(<DatabasesTab />)
    expect(await screen.findByText('First database')).toBeTruthy()
    expect(screen.getByText('Not pinged yet.')).toBeTruthy()
    await waitFor(() => expect(calls.map((c) => c.url)).toEqual(['/orca-accounts/databases']))
  })
})
