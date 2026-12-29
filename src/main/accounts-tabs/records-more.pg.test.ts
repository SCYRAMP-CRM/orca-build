// Email, Platform accounts and Databases on the records' own structure, with made-up rows. Skipped without the throwaway Postgres.
import { randomBytes } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AccountsHttpError } from '../accounts-projects/errors'
import { decryptPassword } from './crypto-v1'
import { dropDatabase, formFor, newRig, originalDatabase, pgAvailable, psql } from './pg-test-rig'

const OWNER = { role: 'owner', userId: 'person-1', displayName: 'Test Owner' } as const
const KEY = randomBytes(32)
const KEY_TEXT = `${KEY.toString('base64')}\n`
const PASSWORD = 'made-up-mailbox-pass-77'
const PLATFORM_PASSWORD = 'made-up-platform-pass-91'

const code = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise
    return 'no error'
  } catch (error) {
    return error instanceof AccountsHttpError
      ? `${error.code}:${error.status}`
      : `other:${String(error)}`
  }
}

describe.skipIf(!pgAvailable)(
  'email, platform accounts and databases on the records structure',
  () => {
    const db = pgAvailable ? originalDatabase() : { name: '' }
    const rig = pgAvailable ? newRig() : (null as never)
    let cb = ''

    const structure = (): string =>
      psql(
        db.name,
        `select md5(string_agg(x, '|' order by x)) from (
         select 'c:' || table_name || '.' || column_name || ':' || data_type as x from information_schema.columns where table_schema = 'sad'
         union all select 'p:' || tablename || '.' || policyname || '.' || coalesce(qual, '') from pg_policies where schemaname = 'sad'
         union all select 'g:' || table_name || '.' || grantee || '.' || privilege_type from information_schema.role_table_grants where table_schema = 'sad') s`
      ).trim()
    let before = ''

    beforeAll(async () => {
      cb = psql(
        db.name,
        `insert into sad.account_codebase (owner_id, source, name) values ('person-1', 'app', 'Made Up Shop') returning id`
      )
        .trim()
        .split('\n')[0]
      before = structure()
      await rig.connection.saveConnection(OWNER, formFor(db, { keyText: KEY_TEXT }))
      await rig.source.refreshKey()
    })
    afterAll(() => {
      if (pgAvailable) {
        dropDatabase(db)
      }
    })

    it('email accounts: add with a sealed password, list without it, show on request, edit, switch off and on', async () => {
      const w = rig.emailWrite
      const made = await w.create('person-1', {
        address: 'ann@example.invalid',
        recoveryEmail: 'rec@example.invalid',
        phone: '0000',
        note: 'office mailbox',
        disabled: false,
        password: PASSWORD,
        keepNote: false
      })
      const list = await rig.email.list('person-1')
      expect(list.connected && list.accounts).toHaveLength(1)
      expect(JSON.stringify(list)).not.toContain(PASSWORD)
      expect(list.connected && list.accounts[0]).toMatchObject({
        address: 'ann@example.invalid',
        hasPassword: true
      })
      // The sealed text is in the original's format and opens with the shared key.
      const sealed = psql(
        db.name,
        `select password_enc from sad.account_email where id = '${made.id}'`
      ).trim()
      expect(sealed).toMatch(/^v1:/)
      expect(decryptPassword(KEY, sealed)).toBe(PASSWORD)
      expect((await w.reveal('person-1', made.id)).password).toBe(PASSWORD)
      expect(await code(w.reveal('person-2', made.id))).toBe('not_found:404')
      expect(await rig.email.list('person-2')).toMatchObject({ connected: true, accounts: [] })
      await w.update('person-1', made.id, {
        address: 'ann@example.invalid',
        recoveryEmail: '',
        phone: '1111',
        note: '',
        disabled: false,
        password: '',
        keepNote: true
      })
      expect((await w.reveal('person-1', made.id)).password).toBe(PASSWORD)
      await w.disable('person-1', made.id)
      expect(
        (await rig.email.list('person-1')).connected &&
          ((await rig.email.list('person-1')) as { accounts: unknown[] }).accounts
      ).toHaveLength(0)
      expect(
        ((await rig.email.list('person-1', { disabled: true })) as { accounts: unknown[] }).accounts
      ).toHaveLength(1)
      await w.enable('person-1', made.id)
      expect(
        await code(
          w.create('person-1', {
            address: 'not an address',
            note: '',
            disabled: false,
            password: null,
            keepNote: false
          })
        )
      ).toBe('invalid:400')
    })

    it('platform accounts: add with codebases and a password, password states, show, switch off and on', async () => {
      const w = rig.platformWrite
      const made = await w.create('person-1', {
        platform: 'Vercel',
        accountType: 'team',
        name: 'Made Up Team',
        signInEmail: 'ann@example.invalid',
        phone: '',
        contactName: 'Ann',
        note: 'deploys',
        codebases: [cb],
        password: PLATFORM_PASSWORD,
        disabled: false
      })
      const list = await rig.platforms.list('person-1')
      expect(list.connected && list.accounts[0]).toMatchObject({
        platform: 'Vercel',
        passwordState: 'stored'
      })
      expect(JSON.stringify(list)).not.toContain(PLATFORM_PASSWORD)
      expect(
        list.connected && list.accounts[0].codebases.map((c: { name: string }) => c.name)
      ).toEqual(['Made Up Shop'])
      expect((await w.reveal('person-1', made.id)).password).toBe(PLATFORM_PASSWORD)
      await w.passwordDisable('person-1', made.id)
      expect(await code(w.reveal('person-1', made.id))).toBe('conflict:409')
      expect(
        (await rig.platforms.list('person-1')).connected &&
          ((await rig.platforms.list('person-1')) as { accounts: { passwordState: string }[] })
            .accounts[0].passwordState
      ).toBe('disabled')
      await w.passwordEnable('person-1', made.id)
      expect((await w.reveal('person-1', made.id)).password).toBe(PLATFORM_PASSWORD)
      await w.update('person-1', made.id, {
        platform: 'Vercel',
        accountType: 'team',
        name: 'Renamed Team',
        signInEmail: 'ann@example.invalid',
        phone: '',
        password: '',
        disabled: false
      })
      expect(
        ((await rig.platforms.list('person-1')) as { accounts: { name: string }[] }).accounts[0]
          .name
      ).toBe('Renamed Team')
      await w.disable('person-1', made.id)
      await w.enable('person-1', made.id)
      expect(await code(w.reveal('person-2', made.id))).toBe('not_found:404')
    })

    it('databases: the records database is listed without its address, and a ping signs in and asks select 1', async () => {
      const list = await rig.databases.list()
      expect(list.databases).toHaveLength(1)
      expect(JSON.stringify(list)).not.toContain('localhost')
      expect(JSON.stringify(list)).not.toContain(db.name)
      const ping = await rig.databases.ping('person-1', 'other')
      expect(ping).toMatchObject({ key: 'other', state: 'up', reason: null })
      expect(await code(rig.databases.ping('person-1', 'crm'))).toBe('not_found:404')
    })

    it('databases: the owner adds a second one, kept sealed, checked by its port only, its link opened by the browser, never fetched by the server', async () => {
      const twin = newRig(rig.sealer)
      const calls: string[] = []
      const { createAccountsDatabases } = await import('./databases')
      const databases = createAccountsDatabases({
        source: twin.source,
        files: twin.files,
        port: async () => 0,
        checks: {
          tcp: async (host, port) => {
            calls.push(`${host}:${port}`)
            if (port === 9) {
              throw new Error('closed')
            }
          }
        }
      })
      expect((await databases.list()).second).toEqual({
        saved: false,
        name: null,
        port: null,
        link: null
      })
      await expect(
        databases.saveSecond({ name: '', host: 'db.example.test', port: 5432 })
      ).rejects.toThrow()
      await expect(
        databases.saveSecond({ name: 'CRM', host: 'http://x', port: 5432 })
      ).rejects.toThrow()
      await expect(
        databases.saveSecond({ name: 'CRM', host: 'db.example.test', port: 99999 })
      ).rejects.toThrow()
      await expect(
        databases.saveSecond({
          name: 'CRM',
          host: 'db.example.test',
          port: 5432,
          url: 'https://u:p@x.example.test'
        })
      ).rejects.toThrow()
      const list = await databases.saveSecond({
        name: 'The CRM',
        host: 'db.example.test',
        port: 6543,
        url: 'https://crm.example.test/api'
      })
      expect(list.databases.map((d) => d.label)).toEqual(['Records database', 'The CRM'])
      expect(list.second).toEqual({
        saved: true,
        name: 'The CRM',
        port: 6543,
        link: 'https://crm.example.test/api'
      })
      expect(JSON.stringify(list)).not.toContain('db.example.test')
      const saved = readdirSync(join(twin.dataDir, 'accounts-projects'))
        .map((f) => readFileSync(join(twin.dataDir, 'accounts-projects', f), 'utf8'))
        .join('\n')
      expect(saved).not.toContain('db.example.test')
      expect((await databases.ping('person-1', 'crm')).state).toBe('up')
      expect(calls).toEqual(['db.example.test:6543'])
      await databases.saveSecond({ name: 'Down', host: 'db.example.test', port: 9 })
      expect(await databases.ping('person-1', 'crm')).toMatchObject({
        state: 'down',
        reason: 'The port does not answer.'
      })
      // A saved link is never fetched: a listener on a port of its own sees nothing, however the ping goes.
      const seen: string[] = []
      const listener = createServer((request, response) => {
        seen.push(`${request.method} ${request.url}`)
        response.statusCode = 302
        response.setHeader('location', 'http://127.0.0.1:9/')
        response.end()
      })
      await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', resolve))
      const listenerPort = (listener.address() as { port: number }).port
      try {
        const real = createAccountsDatabases({
          source: twin.source,
          files: twin.files,
          port: async () => 0
        })
        await real.saveSecond({
          name: 'Link',
          host: '127.0.0.1',
          port: listenerPort,
          url: `http://127.0.0.1:${listenerPort}/secret`
        })
        expect(await real.ping('person-1', 'crm')).toMatchObject({ state: 'up', reason: null })
        expect((await real.list()).second?.link).toBe(`http://127.0.0.1:${listenerPort}/secret`)
        expect(seen).toEqual([])
        // Only the saved host and port are tried: a link on another host is not even resolved.
        await real.saveSecond({
          name: 'Elsewhere',
          host: '127.0.0.1',
          port: listenerPort,
          url: 'http://link-that-is-never-looked-up.invalid/'
        })
        expect(await real.ping('person-1', 'crm')).toMatchObject({ state: 'up' })
        expect(seen).toEqual([])
        expect((await real.ping('person-1', 'crm')).checked).not.toContain('web address')
      } finally {
        await new Promise<void>((resolve) => listener.close(() => resolve()))
      }
      expect((await databases.forgetSecond()).second?.saved).toBe(false)
      expect(await code(databases.ping('person-1', 'crm'))).toBe('not_found:404')
    })

    it('left the database structure exactly as the original made it', () => {
      expect(structure()).toBe(before)
    })
  }
)
