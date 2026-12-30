// The CRM sign-in alone opens Orca on the names of the settings list (what a bridge or Tailscale Serve puts in Host), for the recorded
// owner only. Made-up accounts and a made-up CRM; the requests are what the server sees behind such a door.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { entryAddressOf, isEntryHost, upgradeAllowed } from './local-entry-hosts'
import { createLocalEntry, type LocalEntry, type LocalEntryRuntime } from './local-entry'

type Account = { id: string; org: string; name: string; password: string }
const OWNER: Account = { id: 'u-owner', org: 'o-1', name: 'Test Owner', password: 'right-password' }
const OTHER: Account = { id: 'u-other', org: 'o-1', name: 'Someone Else', password: 'other-pw' }
const BIND = 'b'.repeat(43)
const BIND_HASH = createHash('sha256').update(BIND).digest('base64url')

// What the bridge sends: its own internal name in Host (and Origin), whatever the visitor typed.
const INTERNAL = 'internal.example.ts.net:16787'
const NEW_NAME = 'tailnet-new.example.ts.net:16787'
const PAGES = [
  'orca-pc.bridge-a.example:16787',
  'orca-pc.bridge-a.example',
  'orca-pc.bridge-b.example:16787',
  NEW_NAME,
  INTERNAL
]

function fakeCrm() {
  const accounts = new Map<string, Account>([
    ['owner', OWNER],
    ['other', OTHER]
  ])
  const live = new Map<string, Account>()
  let logins = 0
  const server = createServer((req, res) => {
    const who = live.get(/crm_token=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '')
    const json = (status: number, body: unknown, headers: Record<string, string> = {}): void => {
      res
        .writeHead(status, { 'Content-Type': 'application/json', ...headers })
        .end(JSON.stringify(body))
    }
    if (req.url === '/v1/auth/login' && req.method === 'POST') {
      let raw = ''
      req.on('data', (chunk) => (raw += chunk))
      req.on('end', () => {
        logins += 1
        const body = JSON.parse(raw) as { username: string; password: string }
        const account = accounts.get(body.username)
        if (!account || account.password !== body.password) {
          return json(401, {})
        }
        const token = `t-${account.id}-${logins}`
        live.set(token, account)
        return json(200, {}, { 'Set-Cookie': `crm_token=${token}; Max-Age=600; HttpOnly` })
      })
      return
    }
    if (!who) {
      return json(401, {})
    }
    if (req.url === '/v1/auth/me') {
      return json(200, { user: { id: who.id, fullName: who.name } })
    }
    return json(200, { userId: who.id, organization: { id: who.org } })
  })
  return server
}

describe('names of the list', () => {
  const policy = { hosts: [INTERNAL, NEW_NAME, 'orca-pc.bridge-a.example'], strictHosts: true }
  it('accepts exactly the listed names, never a loopback name, an IP address or a pattern', () => {
    expect(isEntryHost(INTERNAL, policy)).toBe(true)
    expect(isEntryHost('ORCA-PC.BRIDGE-A.EXAMPLE', policy)).toBe(true)
    for (const bad of [
      'orca-pc.bridge-a.example:16787',
      'evil.example',
      `x.${INTERNAL}`,
      'localhost:16787',
      '127.0.0.1:16787',
      '100.64.0.77:16787',
      undefined,
      '*.ts.net'
    ]) {
      expect(isEntryHost(bad, policy)).toBe(false)
    }
  })
  it("takes the page's address only when it is exactly one listed name", () => {
    const hosts = { hosts: PAGES, strictHosts: true }
    expect(entryAddressOf({ host: INTERNAL, 'x-orca-entry-address': PAGES[0] }, hosts)).toBe(
      PAGES[0]
    )
    expect(entryAddressOf({ host: INTERNAL }, hosts)).toBe(INTERNAL)
    for (const bad of [
      'evil.example',
      'ORCA-PC.BRIDGE-A.EXAMPLE:16787',
      'orca-pc.bridge-a.example:1',
      ['a', 'b']
    ]) {
      expect(
        entryAddressOf({ host: INTERNAL, 'x-orca-entry-address': bad as string }, hosts)
      ).toBeNull()
    }
  })
  it('lets a socket in only from a page of its own name', () => {
    expect(upgradeAllowed({ host: INTERNAL, origin: `https://${INTERNAL}` }, policy)).toBe(true)
    expect(upgradeAllowed({ host: INTERNAL, origin: 'https://evil.example' }, policy)).toBe(false)
    expect(upgradeAllowed({ host: 'evil.example', origin: 'https://evil.example' }, policy)).toBe(
      false
    )
  })
})

describe('local entry on a name of the list', () => {
  let dir: string
  let crm: Server
  let entryServer: Server
  let entry: LocalEntry
  let port: number
  let minted: string[]
  let revoked: string[]
  let logged: string[]

  const runtime = (): LocalEntryRuntime => ({
    mint: (endpoint, name) => {
      minted.push(`${endpoint}|${name}`)
      return { pairing: `code-${minted.length}`, deviceId: `dev-${minted.length}` }
    },
    revoke: (id) => (revoked.push(id), true)
  })

  function serve(target: LocalEntry): Promise<Server> {
    const server = createServer(async (req, res) => {
      if (await target.guard(req, res)) {
        return
      }
      if (await target.handles(req)) {
        void target.handle(req, res)
        return
      }
      res.writeHead(405).end()
    })
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
  }

  type Answer = { status: number; body: Record<string, unknown>; setCookie: string[] }
  function call(
    path: string,
    host: string,
    body: unknown,
    headers: Record<string, string> = {},
    method = 'POST'
  ): Promise<Answer> {
    return new Promise((resolve, reject) => {
      const text = body === undefined ? '' : JSON.stringify(body)
      const req = httpRequest(
        {
          host: '127.0.0.1',
          port,
          path,
          method,
          headers: {
            'Content-Type': 'application/json',
            Host: host,
            Origin: `https://${host}`,
            'Sec-Fetch-Site': 'same-origin',
            'Content-Length': Buffer.byteLength(text),
            ...headers
          }
        },
        (res) => {
          let raw = ''
          res.on('data', (chunk) => (raw += chunk))
          res.on('end', () =>
            resolve({
              status: res.statusCode ?? 0,
              body: raw ? JSON.parse(raw) : {},
              setCookie: res.headers['set-cookie'] ?? []
            })
          )
        }
      )
      req.on('error', reject)
      req.end(text)
    })
  }

  const cookieOf = (answer: Answer): string => answer.setCookie[0].split(';')[0]
  const signIn = (host: string, user: 'owner' | 'other' = 'owner', extra = {}) =>
    call('/orca-crm/sign-in', host, {
      username: user,
      password: user === 'owner' ? OWNER.password : OTHER.password,
      bindHash: BIND_HASH,
      ...extra
    })
  const confirmOwner = (): void => {
    mkdirSync(join(dir, 'local-entry'), { recursive: true })
    writeFileSync(
      join(dir, 'local-entry', 'owner.json'),
      JSON.stringify({
        version: 1,
        userId: OWNER.id,
        organizationId: OWNER.org,
        displayName: OWNER.name,
        confirmedAt: 1
      })
    )
  }

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'local-entry-names-'))
    crm = fakeCrm()
    await new Promise<void>((resolve) => crm.listen(0, '127.0.0.1', resolve))
    const crmUrl = `http://127.0.0.1:${(crm.address() as AddressInfo).port}`
    writeFileSync(
      join(dir, 'crm-entry.json'),
      JSON.stringify({
        crmUrl,
        strictHosts: true,
        hosts: PAGES,
        graceMinutes: 10,
        claimOrganizations: [OWNER.org]
      })
    )
    minted = []
    revoked = []
    logged = []
    entry = createLocalEntry({ profile: dir, runtime, log: (line) => logged.push(line) })
    entryServer = await serve(entry)
    port = (entryServer.address() as AddressInfo).port
  })

  afterEach(() => {
    entryServer.close()
    crm.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('tells the Accounts page the names it lists for itself and the one a request was opened on', async () => {
    expect(await entry.entryHosts()).toEqual(PAGES.map((page) => page.toLowerCase()))
    const opened = async (host: string, address?: string) =>
      await entry.openedAddress({
        headers: { host, ...(address ? { 'x-orca-entry-address': address } : {}) }
      } as never)
    expect(await opened(PAGES[0])).toBe(PAGES[0])
    expect(await opened(INTERNAL, PAGES[3])).toBe(PAGES[3])
    // This computer's own address, an address that is not listed and a made-up header name nothing.
    expect(await opened('127.0.0.1:16787')).toBeNull()
    expect(await opened('localhost:16787')).toBeNull()
    expect(await opened('unlisted.example.net:16787')).toBeNull()
    expect(await opened(INTERNAL, 'unlisted.example.net:16787')).toBeNull()
  })

  it('opens Orca for the recorded owner with the CRM sign-in alone, in the name the page was opened on', async () => {
    confirmOwner()
    const signedIn = await signIn(INTERNAL)
    expect(signedIn.status).toBe(200)
    // Host-only, Secure, HttpOnly, SameSite=Strict, no Domain, and the __Host- name.
    const cookie = signedIn.setCookie[0]
    expect(cookie).toMatch(/^__Host-orca_le_16787=/)
    expect(cookie).toMatch(/; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=\d+$/)
    expect(cookie).not.toMatch(/Domain=/i)
    for (const page of PAGES) {
      const connect = await call(
        '/orca-connect',
        INTERNAL,
        {},
        { Cookie: cookieOf(signedIn), 'x-orca-entry-bind': BIND, 'x-orca-entry-address': page }
      )
      expect(connect.status).toBe(200)
      expect(connect.body).toEqual({ access: expect.stringMatching(/^code-/) })
      expect(minted.at(-1)).toBe(`wss://${page}|Browser (Test Owner)`)
    }
    // The profile answers too, for the same session and second value only.
    const profile = await call(
      '/orca-auth/profile',
      INTERNAL,
      undefined,
      { Cookie: cookieOf(signedIn), 'x-orca-entry-bind': BIND },
      'GET'
    )
    expect(profile.status).toBe(200)
    expect(profile.body).toMatchObject({ displayName: 'Test Owner' })
  })

  it('hands the Notes relay the same sign-in on the name it was made on, and on no other name, never through Funnel', async () => {
    confirmOwner()
    const signedIn = await signIn(INTERNAL)
    const cookie = cookieOf(signedIn)
    const seen = async (host: string, extra: Record<string, string> = {}, bind = true) =>
      await entry.crmToken({
        headers: { host, cookie, ...(bind ? { 'x-orca-entry-bind': BIND } : {}), ...extra }
      } as never)
    expect(await seen(INTERNAL)).toMatch(/^t-u-owner-/)
    // A sign-in made on one name is not good on another name, an unlisted name, or without the page's second value.
    expect(await seen(NEW_NAME)).toBeNull()
    expect(await seen('evil.example:16787')).toBeNull()
    expect(await seen(INTERNAL, {}, false)).toBeNull()
    expect(await seen(INTERNAL, { 'tailscale-funnel-request': '?1' })).toBeNull()
  })

  it('refuses another account, and a computer with no owner is never claimed from a name', async () => {
    expect((await signIn(INTERNAL, 'other')).status).toBe(403)
    // No owner recorded: nobody signs in from a name, and nothing is recorded.
    const early = await signIn(INTERNAL)
    expect(early.status).toBe(403)
    expect(early.body.code).toBe('not_local')
    expect(existsSync(join(dir, 'local-entry', 'owner.json'))).toBe(false)
    confirmOwner()
    const other = await signIn(INTERNAL, 'other')
    expect(other.status).toBe(403)
    expect(other.body.code).toBe('not_owner')
    expect(other.setCookie).toEqual([])
    expect(minted).toEqual([])
  })

  it('needs the second value, the same name, and a listed address', async () => {
    confirmOwner()
    const signedIn = await signIn(INTERNAL)
    const cookie = cookieOf(signedIn)
    const ask = (host: string, headers: Record<string, string>) =>
      call('/orca-connect', host, {}, headers)
    // The cookie alone, a wrong second value.
    expect((await ask(INTERNAL, { Cookie: cookie })).status).toBe(401)
    expect(
      (await ask(INTERNAL, { Cookie: cookie, 'x-orca-entry-bind': 'x'.repeat(43) })).status
    ).toBe(401)
    // A cookie made on one name is no good on another listed name.
    expect((await ask(NEW_NAME, { Cookie: cookie, 'x-orca-entry-bind': BIND })).status).toBe(401)
    // The page's address must be exactly a listed name.
    for (const address of [
      'evil.example',
      'ORCA-PC.BRIDGE-A.EXAMPLE',
      'orca-pc.bridge-a.example:1',
      `x.${INTERNAL}`
    ]) {
      const refused = await ask(INTERNAL, {
        Cookie: cookie,
        'x-orca-entry-bind': BIND,
        'x-orca-entry-address': address
      })
      expect(refused.status).toBe(403)
      expect(refused.body.code).toBe('foreign_origin')
    }
    expect(minted).toEqual([])
  })

  it('refuses names and origins that are not on the list, and another site', async () => {
    confirmOwner()
    // Host not on the list: the strict host check answers before anything else.
    expect((await signIn('evil.example:16787')).status).toBe(421)
    expect((await signIn('orca-pc.bridge-a.example:16788')).status).toBe(421)
    // A listed name from a page of another origin or site.
    const wrongOrigin = await call(
      '/orca-crm/sign-in',
      INTERNAL,
      { username: 'owner', password: OWNER.password, bindHash: BIND_HASH },
      { Origin: 'https://evil.example' }
    )
    expect(wrongOrigin.status).toBe(403)
    const crossSite = await call(
      '/orca-crm/sign-in',
      INTERNAL,
      { username: 'owner', password: OWNER.password, bindHash: BIND_HASH },
      { 'Sec-Fetch-Site': 'cross-site' }
    )
    expect(crossSite.status).toBe(403)
  })

  it('opens nothing through Funnel, and never hands the repair relay to a name', async () => {
    confirmOwner()
    const funnel = await signIn(INTERNAL, 'owner', {})
    expect(funnel.status).toBe(200)
    const viaFunnel = await call(
      '/orca-connect',
      INTERNAL,
      {},
      { Cookie: cookieOf(funnel), 'x-orca-entry-bind': BIND, 'Tailscale-Funnel-Request': '?1' }
    )
    expect(viaFunnel.status).toBe(403)
    expect(viaFunnel.body.code).toBe('not_allowed')
    const funnelSignIn = await call(
      '/orca-crm/sign-in',
      INTERNAL,
      { username: 'owner', password: OWNER.password, bindHash: BIND_HASH },
      { 'Tailscale-Funnel-Request': '?1' }
    )
    expect(funnelSignIn.status).toBe(403)
    // The update relay is not one of the routes a name gets: the request falls through to whatever else answers it.
    const relay = await call('/orca-update', INTERNAL, {}, {})
    expect(relay.status).toBe(405)
  })

  it('keeps this computer\u2019s own address as it was: plain cookie named by port', async () => {
    confirmOwner()
    const local = await call(
      '/orca-crm/sign-in',
      `localhost:${port}`,
      { username: 'owner', password: OWNER.password, bindHash: BIND_HASH },
      { Origin: `http://localhost:${port}` }
    )
    expect(local.status).toBe(200)
    expect(local.setCookie[0]).toMatch(new RegExp(`^orca_le_${port}=.*HttpOnly; SameSite=Strict`))
    expect(local.setCookie[0]).not.toMatch(/Secure/)
  })
})
