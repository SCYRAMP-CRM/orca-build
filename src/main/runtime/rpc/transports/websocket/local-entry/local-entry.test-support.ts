import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, vi } from 'vitest'
import { createLocalEntry, type LocalEntry, type LocalEntryRuntime } from './local-entry'

export type Account = { id: string; org: string; name: string; password: string }
export const BIND = 'b'.repeat(43)
export const BIND_HASH = createHash('sha256').update(BIND).digest('base64url')
export const OWNER: Account = {
  id: 'u-owner',
  org: 'o-1',
  name: 'Test Owner',
  password: 'right-password'
}
export const OTHER: Account = {
  id: 'u-other',
  org: 'o-1',
  name: 'Someone Else',
  password: 'other-password'
}

function fakeCrm() {
  const accounts = new Map<string, Account>([
    ['owner', OWNER],
    ['other', OTHER]
  ])
  const live = new Map<string, Account>()
  const state = { down: false, rejectAll: false, logins: 0, maxAgeSeconds: 600, calls: 0 }
  const server = createServer((req, res) => {
    state.calls += 1
    if (state.down) {
      res.writeHead(503).end()
      return undefined
    }
    const cookie = /crm_token=([^;]+)/.exec(req.headers.cookie ?? '')?.[1]
    const who = cookie ? live.get(cookie) : undefined
    const json = (status: number, body: unknown, headers: Record<string, string> = {}): void => {
      res
        .writeHead(status, { 'Content-Type': 'application/json', ...headers })
        .end(JSON.stringify(body))
    }
    if (req.url === '/v1/auth/login' && req.method === 'POST') {
      let raw = ''
      req.on('data', (chunk) => (raw += chunk))
      req.on('end', () => {
        state.logins += 1
        const body = JSON.parse(raw) as { username: string; password: string }
        const account = accounts.get(body.username)
        if (!account || account.password !== body.password) {
          return json(401, { error: 'no' })
        }
        const token = `t-${account.id}-${state.logins}`
        live.set(token, account)
        return json(
          200,
          { user: { id: account.id } },
          { 'Set-Cookie': `crm_token=${token}; Max-Age=${state.maxAgeSeconds}; HttpOnly` }
        )
      })
      return undefined
    }
    if (!who || state.rejectAll) {
      return json(401, {})
    }
    if (req.url === '/v1/auth/me') {
      return json(200, { user: { id: who.id, fullName: who.name } })
    }
    if (req.url === '/v1/org/me') {
      return json(200, { userId: who.id, organization: { id: who.org } })
    }
    return json(404, {})
  })
  return { server, state, live }
}

export function installEntryFixture() {
  let dir: string
  let crm: ReturnType<typeof fakeCrm>
  let crmUrl: string
  let entryServer: Server
  let port: number
  let entry: LocalEntry
  let minted: string[]
  let revoked: string[]
  let runtime: LocalEntryRuntime
  let clock: number
  let logged: string[]
  /** The lines about saved sign-ins changing, kept apart from the rest. */
  let changes: string[]

  const sealer = {
    seal: (text: string) => Buffer.from(text).toString('base64'),
    unseal: (sealed: string) => Buffer.from(sealed, 'base64').toString()
  }
  const build = (withSealer = true): LocalEntry =>
    createLocalEntry({
      profile: dir,
      runtime: () => runtime,
      now: () => clock,
      sealer: withSealer ? sealer : null,
      log: (line) => (line.includes(' a saved sign-in ') ? changes : logged).push(line)
    })

  function serve(target: LocalEntry, listenPort = 0): Promise<Server> {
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
    return new Promise((resolve) => server.listen(listenPort, '127.0.0.1', () => resolve(server)))
  }

  function post(path: string, body: unknown, headers: Record<string, string> = {}) {
    return new Promise<{ status: number; body: Record<string, unknown>; cookie: string | null }>(
      (resolve, reject) => {
        const text = body === undefined ? '' : JSON.stringify(body)
        const req = httpRequest(
          {
            host: '127.0.0.1',
            port,
            path,
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              // A kept socket outlives a restart done within one test; Bun reuses it before reading
              // the old server's close, and the request after a restart then fails with ECONNRESET.
              Connection: 'close',
              Host: `localhost:${port}`,
              Origin: `http://localhost:${port}`,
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
                cookie: res.headers['set-cookie']?.[0]?.split(';')[0] ?? null
              })
            )
          }
        )
        req.on('error', reject)
        req.end(text)
      }
    )
  }

  const withEntry = (signIn: { cookie: string | null }) => ({
    Cookie: signIn.cookie as string,
    'x-orca-entry-bind': BIND
  })

  const confirmOwner = (account: Account = OWNER): void => {
    mkdirSync(join(dir, 'local-entry'), { recursive: true })
    writeFileSync(
      join(dir, 'local-entry', 'owner.json'),
      JSON.stringify({
        version: 1,
        userId: account.id,
        organizationId: account.org,
        displayName: account.name,
        confirmedAt: 1
      })
    )
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.UTC(2026, 0, 1))
    dir = mkdtempSync(join(tmpdir(), 'local-entry-'))
    clock = Date.now()
    crm = fakeCrm()
    await new Promise<void>((resolve) => crm.server.listen(0, '127.0.0.1', resolve))
    crmUrl = `http://127.0.0.1:${(crm.server.address() as AddressInfo).port}`
    writeFileSync(
      join(dir, 'crm-entry.json'),
      JSON.stringify({
        crmUrl,
        strictHosts: true,
        hosts: ['pc.ts.net:1'],
        graceMinutes: 10,
        claimOrganizations: [OWNER.org]
      })
    )
    minted = []
    revoked = []
    logged = []
    changes = []
    runtime = {
      mint: (endpoint, name) => {
        minted.push(`${endpoint}|${name}`)
        return { pairing: `code-${minted.length}`, deviceId: `dev-${minted.length}` }
      },
      revoke: (id) => (revoked.push(id), true)
    }
    entry = build()
    entryServer = await serve(entry)
    port = (entryServer.address() as AddressInfo).port
  })

  afterEach(async () => {
    vi.useRealTimers()
    entryServer.close()
    crm.server.close()
    rmSync(dir, { recursive: true, force: true })
  })

  return {
    build,
    serve,
    post,
    withEntry,
    confirmOwner,
    sealer,
    get dir() {
      return dir
    },
    get crm() {
      return crm
    },
    get crmUrl() {
      return crmUrl
    },
    get entryServer() {
      return entryServer
    },
    set entryServer(value: typeof entryServer) {
      entryServer = value
    },
    get port() {
      return port
    },
    set port(value: typeof port) {
      port = value
    },
    get entry() {
      return entry
    },
    set entry(value: typeof entry) {
      entry = value
    },
    get minted() {
      return minted
    },
    get revoked() {
      return revoked
    },
    get runtime() {
      return runtime
    },
    get clock() {
      return clock
    },
    set clock(value: typeof clock) {
      clock = value
    },
    get logged() {
      return logged
    },
    get changes() {
      return changes
    }
  }
}

export function entryPort(server: Server): number {
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Expected a listening TCP server')
  }
  return address.port
}
