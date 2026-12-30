// The Accounts screen over real HTTP: who may call, how a call is refused, and the paths and answers of the records page.
// Parts that need the throwaway Postgres (with the records' own migrations) are skipped without it. Made-up data only.
import { createServer, request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  dropDatabase,
  encryptPassword,
  formFor,
  newRig,
  originalDatabase,
  pgAvailable,
  psql
} from '../../../../../accounts-tabs/pg-test-rig'
import { createAccountsScreen } from './accounts-screen'

const SECRET = 'MADEUP-http-secret-5c21d0'
const KEY = randomBytes(32)

type Fake = { signedIn: boolean; bound: boolean }
type Json = ReturnType<typeof JSON.parse>
type Reply = {
  status: number
  json: Json
  headers: Record<string, string | string[] | undefined>
  raw: string
}

function startHost(
  fake: Fake,
  rig: ReturnType<typeof newRig>
): Promise<{ server: Server; port: number }> {
  const screen = createAccountsScreen({
    profile: 'unused',
    files: rig.files,
    entry: () => ({
      enabled: async () => true,
      crmOrigin: async () => 'http://127.0.0.1',
      crmSessionAlive: async () => true,
      endCrmSession: async () => undefined,
      verifyOrgMember: async () => null,
      crmSession: async (request: { headers: Record<string, string | string[] | undefined> }) =>
        fake.signedIn && request.headers['x-test-owner'] === '1'
          ? ({
              hash: 'h',
              token: 't',
              crmUrl: 'http://crm.invalid',
              userId: 'person-1',
              organizationId: 'org-1',
              displayName: 'The Owner',
              bound: fake.bound
            } as never)
          : null
    })
  })
  const server = createServer(async (req, res) => {
    if (await screen.handles(req)) {
      await screen.handle(req, res)
      return
    }
    res.writeHead(404).end()
  })
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({ server, port: (server.address() as AddressInfo).port })
    )
  )
}

function call(
  port: number,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const text = body === undefined ? undefined : JSON.stringify(body)
    const req = httpRequest(
      {
        host: '127.0.0.1',
        port,
        method,
        path,
        headers: {
          'x-test-owner': '1',
          ...(text
            ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) }
            : {}),
          ...(method !== 'GET' ? { origin: `http://127.0.0.1:${port}` } : {}),
          ...headers
        }
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8')
          let json: unknown = null
          try {
            json = JSON.parse(raw)
          } catch {
            // not json
          }
          resolve({ status: res.statusCode ?? 0, json, headers: res.headers, raw })
        })
      }
    )
    req.on('error', reject)
    req.end(text)
  })
}

describe('accounts screen (no database)', () => {
  const fake: Fake = { signedIn: false, bound: true }
  let h: { server: Server; port: number }
  beforeAll(async () => {
    h = await startHost(fake, newRig())
  })
  afterAll(() => h.server.close())

  it('gives nothing to someone who is not signed in', async () => {
    const status = await call(h.port, 'GET', '/orca-accounts/status')
    expect(status.json).toEqual({ role: 'none', guestSignIn: false })
    for (const [m, p] of [
      ['GET', '/orca-accounts/codebases'],
      ['GET', '/orca-accounts/connection'],
      ['POST', '/orca-accounts/connection/test'],
      ['POST', '/orca-accounts/vars/00000000-0000-4000-8000-000000000000/reveal'],
      ['POST', '/orca-accounts/subsets/00000000-0000-4000-8000-000000000000/reveal']
    ] as const) {
      const r = await call(h.port, m, p, m === 'POST' ? {} : undefined)
      expect(r.status).toBe(401)
      expect(r.json.code).toBe('sign_in_required')
      expect(r.json.error).toBe(r.json.message)
    }
  })

  it('needs the page bind value, a same-origin write and no cross-site read', async () => {
    fake.signedIn = true
    fake.bound = false
    const unbound = await call(h.port, 'GET', '/orca-accounts/codebases')
    expect(unbound.status).toBe(401)
    expect(unbound.headers['x-orca-bind']).toBe('required')
    fake.bound = true
    expect(
      (
        await call(
          h.port,
          'POST',
          '/orca-accounts/connection/test',
          {},
          { origin: 'https://evil.invalid' }
        )
      ).status
    ).toBe(403)
    expect(
      (await call(h.port, 'POST', '/orca-accounts/connection/test', {}, { origin: '' })).status
    ).toBe(403)
    expect(
      (
        await call(h.port, 'GET', '/orca-accounts/codebases', undefined, {
          'sec-fetch-site': 'cross-site'
        })
      ).status
    ).toBe(403)
    expect(
      (
        await call(
          h.port,
          'POST',
          '/orca-accounts/connection/test',
          { a: 1 },
          { 'content-type': 'text/plain' }
        )
      ).status
    ).toBe(400)
    expect((await call(h.port, 'GET', '/orca-accounts/nothing')).status).toBe(404)
    expect((await call(h.port, 'GET', '/orca-accounts/key/load')).status).toBe(405)
    // The old project and set routes are gone; the gift routes answer "not found" while the owner's switch is off.
    for (const p of ['/projects', '/setup/plan', '/gifts', '/people', '/mine']) {
      expect((await call(h.port, 'GET', `/orca-accounts${p}`)).status, p).toBe(404)
    }
    fake.signedIn = false
  })

  it('without a connection says so in the records page words, and the owner state says no-connection', async () => {
    fake.signedIn = true
    expect((await call(h.port, 'GET', '/orca-accounts/status')).json).toMatchObject({
      role: 'owner',
      ownerName: 'The Owner',
      giftsOn: false,
      state: 'no-connection'
    })
    const list = await call(h.port, 'GET', '/orca-accounts/codebases')
    expect(list.status).toBe(200)
    expect(list.json).toMatchObject({ connected: false, reason: 'not-set-up' })
    const tabs = await call(
      h.port,
      'GET',
      '/orca-accounts/codebases/00000000-0000-4000-8000-000000000000/tabs'
    )
    expect(tabs.status).toBe(503)
    fake.signedIn = false
  })
})

describe.skipIf(!pgAvailable)('accounts screen over HTTP with the records structure', () => {
  const fake: Fake = { signedIn: true, bound: true }
  const db = pgAvailable ? originalDatabase() : { name: '' }
  let h: { server: Server; port: number }
  let cb = ''
  beforeAll(async () => {
    h = await startHost(fake, newRig())
    cb = psql(
      db.name,
      `insert into sad.account_codebase (owner_id, source, name) values ('person-1', 'app', 'Made Up Shop') returning id`
    )
      .trim()
      .split('\n')[0]
    const sub = psql(
      db.name,
      `insert into sad.account_env_subset (owner_id, codebase_id, name, sort_order) values ('person-1', '${cb}', 'Backend', 1) returning id`
    )
      .trim()
      .split('\n')[0]
    psql(
      db.name,
      `insert into sad.account_env_var (owner_id, subset_id, name, value_sealed) values ('person-1', '${sub}', 'API_TOKEN', '${encryptPassword(KEY, SECRET)}')`
    )
  })
  afterAll(() => {
    h.server.close()
    if (pgAvailable) {
      dropDatabase(db)
    }
  })

  it('connects, lists, shows the tabs and reveals a value only through a POST', async () => {
    const urls: string[] = []
    const c = (m: string, p: string, b?: unknown) => (urls.push(p), call(h.port, m, p, b))
    const bad = await c('POST', '/orca-accounts/connection', {
      ...formFor(db),
      password: 'nope',
      keyText: KEY.toString('base64')
    })
    expect(bad.status).toBe(503)
    expect(bad.json.code).toBe('login_refused')
    expect(bad.raw).not.toContain('nope')
    const noKey = await c('POST', '/orca-accounts/connection', formFor(db))
    expect(noKey.json).toEqual({ state: 'key-missing' })
    const ok = await c('POST', '/orca-accounts/connection', {
      ...formFor(db),
      keyText: KEY.toString('base64')
    })
    expect(ok.json).toEqual({ state: 'ready', codebases: 1, personIdTyped: false })
    expect((await c('GET', '/orca-accounts/status')).json).toMatchObject({
      role: 'owner',
      state: 'ready',
      codebases: 1,
      giftsOn: false
    })
    const list = await c('GET', '/orca-accounts/codebases')
    expect(list.json.connected).toBe(true)
    expect(list.json.codebases[0].name).toBe('Made Up Shop')
    const tabs = await c('GET', `/orca-accounts/codebases/${cb}/tabs`)
    expect(tabs.raw).not.toContain(SECRET)
    const varId = tabs.json.subsets[0].vars[0].id
    const shown = await c('POST', `/orca-accounts/vars/${varId}/reveal`, {})
    expect(shown.json).toEqual({ value: SECRET })
    expect(
      (await c('POST', `/orca-accounts/subsets/${tabs.json.subsets[0].id}/reveal`, {})).json.values[
        varId
      ]
    ).toBe(SECRET)
    expect((await c('GET', `/orca-accounts/vars/${varId}/reveal`)).status).toBe(405)
    expect(urls.join('\n')).not.toContain(SECRET)
    const added = await c('POST', `/orca-accounts/codebases/${cb}/env`, {
      environment: 'Frontend',
      vars: [{ name: 'A_B', value: 'one' }]
    })
    expect(added.json).toMatchObject({ created: true, added: ['A_B'] })
    const backup = await c('POST', '/orca-accounts/key/backup', {
      passphrase: 'a made up passphrase 99'
    })
    expect(backup.json.file).toContain('orca-accounts-key-backup')
    expect(backup.raw).not.toContain(KEY.toString('base64'))
    expect(
      (await c('POST', '/orca-accounts/key/backup', { passphrase: 'aaaaaaaaaaaaaaaa' })).status
    ).toBe(400)
  })
})
