import { describe, expect, it } from 'vitest'
import { descriptionBlocked, descriptionRefusal, safeDescription } from './account-description'
import { authenticatorWords, checkAuthenticator, hasAuthenticator } from './authenticator'
import { filterEmailRows, statusWords, type EmailAccountRow } from './email-accounts'
import { checkAddress, checkEmailEdit } from './email-edit'
import { checkPlatformAdd } from './platform-add'
import {
  DEFAULT_PER_PAGE,
  NO_PLATFORM_FILTERS,
  filterPlatformRows,
  pagePlan,
  platformChoices,
  platformFiltersOn,
  type PlatformAccountRow
} from './platform-accounts'
import { checkPlatformEdit } from './platform-edit'
import {
  PASSWORD_STATE_WORDS,
  fieldRefusal,
  passwordRepeatedIn,
  passwordStateOf
} from './platform-password'

const mail = (o: Partial<EmailAccountRow>): EmailAccountRow => ({
  id: 'e1',
  address: 'demo@example.com',
  provider: 'example.com',
  note: null,
  noteHidden: false,
  disabled: false,
  usedFor: [],
  recoveryEmail: null,
  phone: null,
  hasPassword: false,
  updatedAt: null,
  authenticatorEmail: null,
  authenticatorApp: null,
  authenticatorNote: null,
  ...o
})
const plat = (o: Partial<PlatformAccountRow>): PlatformAccountRow => ({
  id: 'p1',
  platform: 'vercel',
  platformName: 'Vercel',
  accountType: null,
  accountTypeDisabled: false,
  name: null,
  signInEmail: null,
  emailId: null,
  inEmails: false,
  emailDisabled: false,
  phone: null,
  contactName: null,
  contactLinked: false,
  contactDisabled: false,
  hasPassword: false,
  passwordState: 'none',
  passwordChangedAt: null,
  disabled: false,
  updatedAt: null,
  codebases: [],
  authenticatorEmail: null,
  authenticatorApp: null,
  authenticatorNote: null,
  description: null,
  descriptionHidden: false,
  ...o
})

describe('email list rules', () => {
  it('names a state and filters by search word and state', () => {
    const rows = [
      mail({ id: 'a', address: 'one@example.com' }),
      mail({ id: 'b', address: 'two@example.org', phone: '+1 555 0100', disabled: true }),
      mail({ id: 'c', address: 'three@example.net', note: 'Shared inbox' })
    ]
    expect(statusWords(rows[1])).toBe('Switched off')
    expect(statusWords(rows[0])).toBe('Active')
    expect(filterEmailRows(rows, { search: ' 555 ', status: 'all' }).map((r) => r.id)).toEqual([
      'b'
    ])
    expect(filterEmailRows(rows, { search: 'shared', status: 'active' }).map((r) => r.id)).toEqual([
      'c'
    ])
    expect(filterEmailRows(rows, { search: '', status: 'disabled' }).map((r) => r.id)).toEqual([
      'b'
    ])
  })
})

describe('authenticator', () => {
  it('has words that never hold a code, and refuses a note that looks like one', () => {
    const none = { authenticatorEmail: null, authenticatorApp: null, authenticatorNote: null }
    expect(hasAuthenticator(none)).toBe(false)
    expect(authenticatorWords(none)).toBe('No authenticator recorded')
    expect(
      authenticatorWords({
        authenticatorEmail: 'ops@example.com',
        authenticatorApp: 'Authy',
        authenticatorNote: 'my phone'
      })
    ).toBe('Authy on ops@example.com · my phone')
    expect(checkAuthenticator({ authenticatorNote: 'code 123456' }).ok).toBe(false)
    expect(checkAuthenticator({ authenticatorApp: 'Unknown app' }).ok).toBe(false)
    expect(
      checkAuthenticator({
        authenticatorEmail: 'ops@example.com',
        authenticatorApp: 'Authy',
        authenticatorNote: 'my phone'
      }).ok
    ).toBe(true)
  })
})

describe('descriptions and secrets', () => {
  it('refuses a secret-looking text by name, without repeating it, and has no override', () => {
    const key = 'AKIA' + 'ABCDEFGHIJKLMNOP'
    expect(descriptionBlocked(`access ${key}`)).toBe(true)
    const why = descriptionRefusal(`access ${key}`)
    expect(why).toContain('AWS access key')
    expect(why).not.toContain(key)
    expect(descriptionBlocked('Production hosting for the demo shop')).toBe(false)
    expect(safeDescription(`token: ${key}`)).toEqual({ text: null, hidden: true })
  })
})

describe('platform password rules', () => {
  it('has four states and words for them', () => {
    expect(
      passwordStateOf({ hasAppPassword: true, passwordDisabled: false, hasPassword: false })
    ).toBe('stored')
    expect(
      passwordStateOf({ hasAppPassword: true, passwordDisabled: true, hasPassword: true })
    ).toBe('disabled')
    expect(
      passwordStateOf({ hasAppPassword: false, passwordDisabled: false, hasPassword: true })
    ).toBe('crm-only')
    expect(
      passwordStateOf({ hasAppPassword: false, passwordDisabled: false, hasPassword: false })
    ).toBe('none')
    expect(PASSWORD_STATE_WORDS['crm-only']).toBe('Stored on the CRM, not here')
  })
  it('refuses a password repeated in another box, long or short', () => {
    expect(passwordRepeatedIn('longer-pass-1', ['hello longer-pass-1 there'])).toBe(true)
    expect(passwordRepeatedIn('abc', ['xabcx'])).toBe(false)
    expect(passwordRepeatedIn('abc', ['abc'])).toBe(true)
    expect(passwordRepeatedIn('', ['anything'])).toBe(false)
  })
  it('refuses a secret-shaped text in a free box and names it', () => {
    const msg = fieldRefusal('name', 'password: hunter2-demo')
    expect(msg).toContain('The name looks like')
    expect(msg).not.toContain('hunter2')
    expect(fieldRefusal('name', 'demo-team')).toBeNull()
  })
})

describe('form checks (the same rules the server applies)', () => {
  it('email edit', () => {
    expect(checkAddress('not an address').ok).toBe(false)
    expect(checkEmailEdit({ address: 'demo@example.com', password: 'x'.repeat(501) }).ok).toBe(
      false
    )
    const ok = checkEmailEdit({
      address: ' demo@example.com ',
      recoveryEmail: '',
      phone: '+1 555 0100',
      note: 'Main',
      disabled: false,
      password: '',
      keepNote: false
    })
    expect(ok).toEqual({
      ok: true,
      value: {
        address: 'demo@example.com',
        recoveryEmail: null,
        phone: '+1 555 0100',
        note: 'Main',
        disabled: false,
        password: null,
        keepNote: false
      }
    })
  })
  it('platform edit and add', () => {
    expect(checkPlatformEdit({ platform: '' }).ok).toBe(false)
    expect(checkPlatformEdit({ platform: 'Vercel', signInEmail: 'nope' }).ok).toBe(false)
    expect(
      checkPlatformEdit({
        platform: 'Vercel',
        name: 'demo',
        password: 'pw-for-demo-1',
        authenticatorNote: 'pw-for-demo-1'
      }).ok
    ).toBe(false)
    const edit = checkPlatformEdit({ platform: 'Vercel', name: 'demo' })
    expect(edit.ok && 'note' in edit.value).toBe(false)
    expect(checkPlatformAdd({ platform: 'Vercel', codebases: ['not-a-uuid'] }).ok).toBe(false)
    expect(
      checkPlatformAdd({ platform: 'Vercel', contactName: 'Pat', note: 'Hosting', codebases: [] })
        .ok
    ).toBe(true)
  })
})

describe('platform list rules', () => {
  const rows = [
    plat({
      id: 'a',
      platform: 'vercel',
      platformName: 'Vercel',
      name: 'alpha',
      accountType: 'Deployment',
      codebases: [{ codebaseId: 'c1', name: 'shop', parts: ['fe'] }],
      phone: '1'
    }),
    plat({
      id: 'b',
      platform: 'github',
      platformName: 'GitHub',
      name: 'beta',
      inEmails: true,
      authenticatorApp: 'Authy'
    }),
    plat({
      id: 'c',
      platform: 'github',
      platformName: 'GitHub',
      name: 'gamma',
      disabled: true,
      contactLinked: false,
      phone: '2'
    })
  ]
  it('filters like the page does', () => {
    expect(platformFiltersOn(NO_PLATFORM_FILTERS)).toBe(false)
    const f = (o: object) =>
      filterPlatformRows(rows, { ...NO_PLATFORM_FILTERS, ...o }).map((r) => r.id)
    expect(f({})).toEqual(['a', 'b'])
    expect(f({ tab: 'disabled' })).toEqual(['c'])
    expect(f({ platform: 'github' })).toEqual(['b'])
    expect(f({ gap: 'no-codebase' })).toEqual(['b'])
    expect(f({ gap: 'not-in-emails' })).toEqual(['a'])
    expect(f({ noAuthenticator: true })).toEqual(['a'])
    expect(f({ codebase: 'shop' })).toEqual(['a'])
    expect(f({ search: 'BETA' })).toEqual(['b'])
    expect(f({ type: 'none' })).toEqual(['b'])
  })
  it('offers the choices that exist, and pages the list', () => {
    expect(platformChoices(rows)).toEqual({
      types: ['Deployment'],
      platforms: [
        { value: 'github', label: 'GitHub' },
        { value: 'vercel', label: 'Vercel' }
      ],
      codebases: ['shop']
    })
    expect(DEFAULT_PER_PAGE).toBe(20)
    expect(pagePlan(0, 1, 20)).toEqual({ pages: 1, page: 1, from: 0, to: 0 })
    expect(pagePlan(45, 3, 20)).toEqual({ pages: 3, page: 3, from: 41, to: 45 })
    expect(pagePlan(45, 99, 20).page).toBe(3)
  })
})
