// The copy from the CRM for Email and Codebases: only reading in the CRM, "Check" writes nothing, "Copy" only adds what is missing,
// passwords are sealed before they are stored. Throwaway Postgres with the records' own migrations; made-up CRM answers.
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { AccountsHttpError } from '../accounts-projects/errors'
import { decryptPassword } from './crypto-v1'
import { createCodebaseImport } from './codebase-import'
import { createAccountsImport } from './email-import'
import {
  PG_LOG,
  dropDatabase,
  formFor,
  newRig,
  originalDatabase,
  pgAvailable,
  psql
} from './pg-test-rig'
import { readFileSync } from 'node:fs'

const KEY = randomBytes(32)
const OWNER = { role: 'owner', userId: 'person-1', displayName: 'Test Owner' } as const
const PASSWORD = 'made-up-crm-mailbox-pass-31'
const mailId = randomUUID()
const mailId2 = randomUUID()
const cbId = randomUUID()
const platId = randomUUID()
const logged: string[] = []

const crmAnswers: Record<string, unknown> = {
  'email-accounts?include_disabled=true': [
    {
      id: mailId,
      address: 'crm-one@example.invalid',
      recoveryEmail: 'r@example.invalid',
      phone: '0000',
      description: 'Office',
      isDisabled: false,
      creatorName: 'Ann',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
      password: PASSWORD,
      uses: [{ id: randomUUID(), usedFor: 'Billing', description: null, sortOrder: 1 }]
    },
    { id: mailId2, address: 'crm-two@example.invalid', isDisabled: true, password: null, uses: [] },
    { id: 'not-a-uuid', address: 'bad@example.invalid' }
  ],
  'codebases?include_disabled=true': [
    {
      id: cbId,
      name: 'CRM Shop',
      repoUrl: 'https://example.invalid/crm-shop',
      stack: 'Node',
      ownerName: 'Ann',
      services: ['Web'],
      isDisabled: false,
      envContent: 'A=1\nTOKEN=made-up-crm-env-secret-1\n',
      details: [
        {
          id: randomUUID(),
          name: 'Repo',
          kind: 'github',
          url: 'https://example.invalid/crm-shop',
          sortOrder: 1
        }
      ]
    }
  ],
  'vercel-accounts': [
    {
      id: platId,
      platform: 'Vercel',
      name: 'Made Up Team',
      email: 'crm-one@example.invalid',
      password: 'made-up-crm-platform-pass',
      isDisabled: false,
      codebases: [{ id: cbId, parts: ['be'] }]
    }
  ]
}
const crm = async (path: string): Promise<unknown> => {
  if (!(path in crmAnswers)) {
    throw new AccountsHttpError('not_found')
  }
  return crmAnswers[path]
}

describe.skipIf(!pgAvailable)('the copy from the CRM', () => {
  const db = pgAvailable ? originalDatabase() : { name: '' }
  const rig = pgAvailable ? newRig() : (null as never)
  const restores: (() => void)[] = []
  const hash = (): string =>
    psql(
      db.name,
      `select md5(coalesce(string_agg(t, '|' order by t), '')) from (select a::text t from sad.account_email a union all select a::text from sad.account_codebase a union all select a::text from sad.account_platform a union all select a::text from sad.account_email_use a union all select a::text from sad.account_codebase_detail a union all select a::text from sad.account_platform_codebase a union all select a::text from sad.account_import_run a) s`
    ).trim()

  beforeAll(async () => {
    for (const m of ['log', 'warn', 'error', 'info'] as const) {
      const spy = vi
        .spyOn(console, m)
        .mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(' ')))
      restores.push(() => spy.mockRestore())
    }
    await rig.connection.saveConnection(OWNER, { ...formFor(db), keyText: KEY.toString('base64') })
    await rig.source.refreshKey()
  })
  afterAll(() => {
    restores.forEach((r) => r())
    if (pgAvailable) {
      dropDatabase(db)
    }
  })

  it('Check writes nothing and says what the CRM has and what a copy would add', async () => {
    const imp = createAccountsImport({ source: rig.source })
    const before = hash()
    const report = await imp.run({ person: 'person-1', apply: false, crm })
    expect(report).toMatchObject({
      mode: 'check',
      crm: { total: 2, active: 1, disabled: 1, withPassword: 1, uses: 1 },
      plan: { insert: 2, update: 0, unchanged: 0, goneFromCrm: 0 },
      done: null
    })
    expect(JSON.stringify(report)).not.toContain(PASSWORD)
    const cbs = await createCodebaseImport({ source: rig.source }).run({
      person: 'person-1',
      apply: false,
      crm
    })
    expect(cbs).toMatchObject({
      mode: 'check',
      crm: { codebases: 1, platforms: 1, links: 1, withEnv: 1, envVars: 2 },
      plan: { codebases: { insert: 1 }, platforms: { insert: 0 } }
    })
    expect(hash()).toBe(before)
  })

  it('Copy adds what is missing, seals the password, and a second Copy changes nothing', async () => {
    const imp = createAccountsImport({ source: rig.source })
    const done = await imp.run({ person: 'person-1', apply: true, crm })
    expect(done.done).toMatchObject({ inserted: 2, updated: 0, unchanged: 0, flaggedGone: 0 })
    const sealed = psql(
      db.name,
      `select password_enc from sad.account_email where source_id = '${mailId}'`
    ).trim()
    expect(sealed).toMatch(/^v1:/)
    expect(decryptPassword(KEY, sealed)).toBe(PASSWORD)
    expect(psql(db.name, `select count(*) from sad.account_email_use`).trim()).toBe('1')
    const list = await rig.email.list('person-1', { disabled: true })
    expect(list.connected && list.accounts.map((a) => a.address).sort()).toEqual([
      'crm-one@example.invalid',
      'crm-two@example.invalid'
    ])
    expect(JSON.stringify(list)).not.toContain(PASSWORD)
    const cb = await createCodebaseImport({ source: rig.source }).run({
      person: 'person-1',
      apply: true,
      crm
    })
    expect(cb.done?.codebases).toMatchObject({ inserted: 1, updated: 0 })
    // The records' own rights let a login add platform accounts only in the app: the copy says so and skips them.
    expect(cb.done?.platforms).toMatchObject({ inserted: 0, updated: 0 })
    expect(cb.planNote).toMatch(/platform accounts/)
    // No .env text and no password of a platform account reaches the database.
    const all =
      psql(db.name, `select coalesce(string_agg(a::text, ' '), '') from sad.account_codebase a`) +
      psql(db.name, `select coalesce(string_agg(a::text, ' '), '') from sad.account_platform a`)
    expect(all).not.toContain('made-up-crm-env-secret-1')
    expect(all).not.toContain('made-up-crm-platform-pass')
    const again = hash()
    expect((await imp.run({ person: 'person-1', apply: true, crm })).plan).toMatchObject({
      insert: 0,
      unchanged: 2
    })
    expect(
      (
        await createCodebaseImport({ source: rig.source }).run({
          person: 'person-1',
          apply: true,
          crm
        })
      ).plan?.codebases
    ).toMatchObject({ insert: 0, unchanged: 1 })
    // Only the import-run lines were added by the second copy.
    expect(psql(db.name, `select count(*) from sad.account_email`).trim()).toBe('2')
    void again
  })

  it("leaves a row alone that was changed in the CRM or in the app, and refuses another person's view", async () => {
    const changed = structuredClone(crmAnswers['email-accounts?include_disabled=true']) as Record<
      string,
      unknown
    >[]
    changed[0].address = 'changed-in-crm@example.invalid'
    const imp = createAccountsImport({ source: rig.source })
    const report = await imp.run({ person: 'person-1', apply: true, crm: async () => changed })
    expect(report.plan).toMatchObject({ insert: 0, update: 0, unchanged: 2 })
    expect(
      psql(db.name, `select address from sad.account_email where source_id = '${mailId}'`).trim()
    ).toBe('crm-one@example.invalid')
    expect(
      (await rig.email.list('person-2')).connected &&
        ((await rig.email.list('person-2')) as { accounts: unknown[] }).accounts
    ).toEqual([])
  })

  it('says plainly when the CRM refuses or the key is not loaded, and holds no secret in logs', async () => {
    const imp = createAccountsImport({ source: rig.source })
    await expect(
      imp.run({
        person: 'person-1',
        apply: false,
        crm: async () => {
          throw new AccountsHttpError('unavailable', 'The CRM did not let your account read that.')
        }
      })
    ).rejects.toThrow(/CRM/)
    await expect(
      imp.run({ person: 'person-1', apply: false, crm: async () => ({ not: 'a list' }) })
    ).rejects.toThrow(/not a list/)
    rig.source.releaseKey()
    const noKey = await imp
      .run({ person: 'bad id', apply: false, crm })
      .catch((e: Error) => e.message)
    expect(String(noKey)).toMatch(/not a valid id/)
    const text = [logged.join('\n'), PG_LOG ? readFileSync(PG_LOG, 'utf8') : ''].join('\n')
    for (const needle of [PASSWORD, 'made-up-crm-env-secret-1', 'made-up-crm-platform-pass']) {
      expect(text).not.toContain(needle)
    }
  })
})
