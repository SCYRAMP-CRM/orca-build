import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createEmail,
  disableEmail,
  enableEmail,
  loadEmailAccounts,
  revealEmailPassword,
  runEmailImport,
  updateEmail,
  type EmailForm
} from './email-data'
import {
  createPlatform,
  disablePlatform,
  disablePlatformPassword,
  enablePlatform,
  enablePlatformPassword,
  revealPlatformPassword,
  updatePlatform,
  type PlatformAddForm,
  type PlatformForm
} from './platform-edit-data'
import { loadPlatforms } from './platforms-data'

type Call = { url: string; method: string; body: string | undefined }
function fakeServer(answer: (call: Call) => { status: number; body: unknown } | 'drop') {
  const calls: Call[] = []
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const call = {
      url,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? init.body : undefined
    }
    calls.push(call)
    const a = answer(call)
    if (a === 'drop') throw new TypeError('network')
    return new Response(JSON.stringify(a.body), {
      status: a.status,
      headers: { 'content-type': 'application/json' }
    })
  })
  vi.stubGlobal('fetch', fetcher)
  return calls
}
afterEach(() => vi.unstubAllGlobals())

const emailForm: EmailForm = {
  address: 'demo@example.com',
  recoveryEmail: '',
  phone: '',
  note: '',
  disabled: false,
  password: null,
  keepNote: false,
  authenticatorEmail: '',
  authenticatorApp: '',
  authenticatorNote: ''
}
const platformForm: PlatformForm = {
  platform: 'Vercel',
  accountType: '',
  name: 'demo',
  signInEmail: '',
  phone: '',
  disabled: false,
  authenticatorEmail: '',
  authenticatorApp: '',
  authenticatorNote: '',
  password: null
}

describe('email data', () => {
  it('asks the server for the list, with the disabled rows only when asked', async () => {
    const calls = fakeServer(() => ({ status: 200, body: { connected: true, accounts: [] } }))
    expect(await loadEmailAccounts()).toEqual({ ok: true, connected: true, accounts: [] })
    await loadEmailAccounts(undefined, { disabled: true })
    expect(calls.map((c) => c.url)).toEqual([
      '/orca-accounts/email',
      '/orca-accounts/email?disabled=1'
    ])
  })
  it('turns every kind of answer into the words of the page', async () => {
    const say = (status: number, body: unknown) => {
      fakeServer(() => ({ status, body }))
      return loadEmailAccounts()
    }
    expect(
      await say(200, { connected: false, reason: 'no-tables', message: 'Tables missing.' })
    ).toEqual({ ok: true, connected: false, reason: 'no-tables', message: 'Tables missing.' })
    expect(await say(200, { connected: false, reason: 'made-up', message: 'x' })).toMatchObject({
      ok: false,
      why: 'other'
    })
    expect(await say(403, { code: 'not_allowed', message: 'No.' })).toMatchObject({
      ok: false,
      why: 'owner',
      message: 'The email accounts are for the owner of this app.'
    })
    expect(await say(401, { code: 'sign_in_required', message: 'Sign in.' })).toMatchObject({
      ok: false,
      why: 'owner',
      message: 'Sign in first.'
    })
    expect(await say(404, {})).toMatchObject({ ok: false, why: 'other' })
    expect(await say(500, { message: 'The database said no.' })).toMatchObject({
      ok: false,
      why: 'other',
      message: 'The database said no.'
    })
    expect(await say(500, { error: 'Old style sentence.' })).toMatchObject({
      message: 'Old style sentence.'
    })
    fakeServer(() => 'drop')
    expect(await loadEmailAccounts()).toEqual({
      ok: false,
      why: 'down',
      message: "The main PC can't be reached right now."
    })
  })
  it('writes with the right method and path, and the password only in a body', async () => {
    const calls = fakeServer(() => ({ status: 200, body: { ok: true } }))
    await createEmail({ ...emailForm, password: 'made-up-pass-1' })
    await updateEmail('a b/1', emailForm)
    await disableEmail('e1')
    await enableEmail('e1')
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'POST /orca-accounts/email',
      'PUT /orca-accounts/email/a%20b%2F1',
      'POST /orca-accounts/email/e1/disable',
      'POST /orca-accounts/email/e1/enable'
    ])
    expect(calls[0].body).toContain('made-up-pass-1')
    expect(calls.every((c) => !c.url.includes('made-up-pass-1'))).toBe(true)
  })
  it('says why a write failed, in plain words', async () => {
    fakeServer(() => ({ status: 403, body: { code: 'not_allowed' } }))
    await expect(createEmail(emailForm)).rejects.toThrow('This is for the owner of this app.')
    fakeServer(() => ({ status: 401, body: { code: 'sign_in_required' } }))
    await expect(createEmail(emailForm)).rejects.toThrow(
      'Sign in through CRM on this app page to continue.'
    )
    fakeServer(() => ({ status: 401, body: { code: 'sign-in' } }))
    await expect(createEmail(emailForm)).rejects.toThrow(
      'Sign in through CRM on this app page to continue.'
    )
    fakeServer(() => ({
      status: 400,
      body: { code: 'invalid', message: 'The address looks like name@example.com.' }
    }))
    await expect(createEmail(emailForm)).rejects.toThrow('The address looks like name@example.com.')
    fakeServer(() => 'drop')
    await expect(createEmail(emailForm)).rejects.toThrow("The main PC can't be reached right now.")
  })
  it('reveals one password by a POST with no secret in the address', async () => {
    const calls = fakeServer(() => ({ status: 200, body: { password: 'made-up-pass-2' } }))
    expect(await revealEmailPassword('e1')).toBe('made-up-pass-2')
    expect(calls).toEqual([{ url: '/orca-accounts/email/e1/reveal', method: 'POST', body: '{}' }])
    fakeServer(() => ({ status: 200, body: { nothing: true } }))
    await expect(revealEmailPassword('e1')).rejects.toThrow('does not understand')
  })
  it('runs the copy from the CRM as a check or a copy', async () => {
    const report = {
      mode: 'check',
      crm: { total: 2, active: 2, disabled: 0, withPassword: 1, uses: 3, bytes: 100 },
      plan: null,
      planNote: 'No key yet.',
      done: null
    }
    const calls = fakeServer(() => ({ status: 200, body: report }))
    expect(await runEmailImport(false)).toEqual({ ok: true, report })
    await runEmailImport(true)
    expect(calls.map((c) => c.body)).toEqual(['{"apply":false}', '{"apply":true}'])
    fakeServer(() => ({ status: 200, body: { odd: true } }))
    expect(await runEmailImport(false)).toMatchObject({ ok: false })
  })
})

describe('platforms data', () => {
  it('reads the list, with disabled rows only when asked', async () => {
    const calls = fakeServer(() => ({
      status: 200,
      body: { connected: true, accounts: [{ id: 'p1' }] }
    }))
    expect(await loadPlatforms()).toMatchObject({ ok: true, connected: true })
    await loadPlatforms(undefined, { disabled: true })
    expect(calls.map((c) => c.url)).toEqual([
      '/orca-accounts/platforms',
      '/orca-accounts/platforms?disabled=1'
    ])
    fakeServer(() => ({ status: 404, body: {} }))
    expect(await loadPlatforms()).toMatchObject({ ok: false, why: 'other' })
  })
  it('sends each write to its own route', async () => {
    const calls = fakeServer((call) => ({
      status: 200,
      body:
        call.method === 'POST' && call.url === '/orca-accounts/platforms'
          ? { id: 'p-new' }
          : { ok: true }
    }))
    const add: PlatformAddForm = { ...platformForm, contactName: '', note: '', codebases: [] }
    expect(await createPlatform({ ...add, password: 'made-up-pass-3' })).toBe('p-new')
    await updatePlatform('p1', platformForm)
    await disablePlatform('p1')
    await enablePlatform('p1')
    await disablePlatformPassword('p1')
    await enablePlatformPassword('p1')
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'POST /orca-accounts/platforms',
      'PUT /orca-accounts/platforms/p1',
      'POST /orca-accounts/platforms/p1/disable',
      'POST /orca-accounts/platforms/p1/enable',
      'POST /orca-accounts/platforms/p1/password/disable',
      'POST /orca-accounts/platforms/p1/password/enable'
    ])
    expect(calls.every((c) => !c.url.includes('made-up-pass-3'))).toBe(true)
  })
  it('reveals a platform password only when the answer holds one', async () => {
    fakeServer(() => ({ status: 200, body: { password: 'made-up-pass-4' } }))
    expect(await revealPlatformPassword('p1')).toBe('made-up-pass-4')
    fakeServer(() => ({ status: 200, body: {} }))
    await expect(revealPlatformPassword('p1')).rejects.toThrow('The app sent no password.')
    fakeServer(() => ({ status: 403, body: { code: 'not_allowed' } }))
    await expect(revealPlatformPassword('p1')).rejects.toThrow('This is for the owner of this app.')
  })
})
