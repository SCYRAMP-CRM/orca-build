import type { LocalEntry } from './local-entry'
import type { IncomingMessage } from 'node:http'
// Item 310 fix tests. The rig and the attack matrix are copied from the independent check (i310-check, not changed there) and
// adapted: the claim setting is in the settings file and the expectation for raw forwards and strangers is turned round.
// Real listener wiring, real sockets on 127.0.0.1 (ports 19650-19674 only), a made-up CRM, random passwords kept in memory.
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 })

const ROOT = join(tmpdir(), 'orca-i310-fix').replaceAll('\\', '/')
const RUN = `${ROOT}/run`
const CRM_PORT = 19673
const PORT = 19672
const BIND_HASH = createHash('sha256').update('b'.repeat(43)).digest('base64url')
const rnd = (): string => randomBytes(9).toString('hex')

type Acc = { id: string; org: string; name: string; pw: string; role?: string }
const ACCS: Record<string, Acc> = {
  amy: { id: 'u-amy', org: 'o-1', name: 'Amy Made', pw: rnd() },
  ben: { id: 'u-ben', org: 'o-1', name: 'Ben Made', pw: rnd() },
  cat: { id: 'u-cat', org: 'o-2', name: 'Cat Made', pw: rnd() },
  amy2: { id: 'u-amy', org: 'o-2', name: 'Amy Other Org', pw: rnd() },
  adm: { id: 'u-adm', org: 'o-1', name: 'Admin Made', pw: rnd(), role: 'superadmin' },
  noname: { id: 'u-mail', org: 'o-1', name: '', pw: rnd() }
}
const crm = { mode: 'normal', logins: 0, delayMs: 0 }
const tokens = new Map<string, Acc>()

function startCrm(): Promise<Server> {
  const server = createServer((req, res) => {
    const json = (s: number, b: unknown, h: Record<string, string> = {}): void => {
      res.writeHead(s, { 'Content-Type': 'application/json', ...h }).end(JSON.stringify(b))
    }
    if (crm.mode === 'down') {
      res.writeHead(503).end()
      return
    }
    const token = /crm_token=([^;]+)/.exec(req.headers.cookie ?? '')?.[1]
    const who = token ? tokens.get(token) : undefined
    if (req.url === '/v1/auth/login' && req.method === 'POST') {
      let raw = ''
      req.on('data', (c) => (raw += c))
      req.on('end', () => {
        crm.logins += 1
        const body = JSON.parse(raw) as { username: string; password: string }
        const acc = ACCS[body.username]
        setTimeout(() => {
          if (!acc || acc.pw !== body.password) {
            return json(401, {})
          }
          const t = randomBytes(12).toString('hex')
          tokens.set(t, acc)
          json(
            200,
            {},
            crm.mode === 'nocookie' ? {} : { 'Set-Cookie': `crm_token=${t}; Max-Age=3600` }
          )
        }, crm.delayMs)
      })
      return
    }
    if (!who || crm.mode === 'me401') {
      return json(401, {})
    }
    if (req.url === '/v1/auth/me') {
      const user: Record<string, unknown> = { id: who.id, role: who.role }
      if (who.name) {
        user.fullName = who.name
      } else {
        user.email = 'made-up-person@example.invalid'
      }
      return json(200, { user })
    }
    if (req.url === '/v1/org/me') {
      if (crm.mode === 'org404') {
        return json(404, {})
      }
      return json(200, {
        organization: { id: who.org },
        userId: crm.mode === 'orgmismatch' ? 'someone-else' : who.id
      })
    }
    json(404, {})
  })
  return new Promise((r) => server.listen(CRM_PORT, '127.0.0.1', () => r(server)))
}

type Reply = { status: number; head: string; body: string }
function raw(port: number, text: string, waitMs = 3000): Promise<Reply> {
  return new Promise((resolve) => {
    const sock = net.connect(port, '127.0.0.1')
    let data = ''
    const done = (): void => {
      sock.destroy()
      const [head, ...rest] = data.split('\r\n\r\n')
      resolve({
        status: Number(/^HTTP\/1\.\d (\d+)/.exec(head)?.[1] ?? 0),
        head,
        body: rest.join('\r\n\r\n')
      })
    }
    const timer = setTimeout(done, waitMs)
    sock.on('data', (c) => (data += c.toString('latin1')))
    sock.on('close', () => {
      clearTimeout(timer)
      done()
    })
    sock.on('error', () => {})
    sock.write(text)
  })
}

const BODY = (u: string): string =>
  JSON.stringify({ username: u, password: ACCS[u]?.pw ?? 'x', bindHash: BIND_HASH })
function std(port: number, u: string): string[] {
  return [
    `Host: 127.0.0.1:${port}`,
    `Origin: http://127.0.0.1:${port}`,
    'Content-Type: application/json',
    `Content-Length: ${Buffer.byteLength(BODY(u))}`,
    'Connection: close'
  ]
}
function post(
  port: number,
  u: string,
  mut: (l: string[]) => string[] = (l) => l,
  target = '/orca-crm/sign-in',
  method = 'POST'
): string {
  const lines = mut(std(port, u))
  return `${method} ${target} HTTP/1.1\r\n${lines.join('\r\n')}\r\n\r\n${BODY(u)}`
}
const without = (name: string) => (l: string[]) =>
  l.filter((x) => !x.toLowerCase().startsWith(`${name.toLowerCase()}:`))
const replace = (name: string, value: string) => (l: string[]) =>
  l.map((x) => (x.toLowerCase().startsWith(`${name.toLowerCase()}:`) ? `${name}: ${value}` : x))
const add =
  (...more: string[]) =>
  (l: string[]) => [...l, ...more]

type Entry = {
  profile: string
  port: number
  server: Server
  close: () => Promise<void>
  owner: () => { userId: string; organizationId: string; displayName?: string } | null
  ownerRaw: () => string | null
  reset: () => void
  getLocalEntry: () => LocalEntry | null
}
const open: Entry[] = []
async function startEntry(tag: string, cfg: object = {}, port = PORT): Promise<Entry> {
  const profile = `${RUN}/${tag}-${randomBytes(3).toString('hex')}`
  mkdirSync(profile, { recursive: true })
  writeFileSync(
    join(profile, 'crm-entry.json'),
    JSON.stringify({ crmUrl: `http://127.0.0.1:${CRM_PORT}`, claimOrganizations: ['o-1'], ...cfg })
  )
  return reopen(profile, port)
}
async function reopen(profile: string, port = PORT): Promise<Entry> {
  while (open.length) {
    await open
      .pop()!
      .close()
      .catch(() => {})
  }
  process.env.ORCA_USER_DATA = profile
  vi.resetModules()
  const { createWebClientListener } = await import('../web-client-listener')
  const inst = await import('./local-entry-instance')
  const { WebSocketServer } = await import('ws')
  const server = createServer(createWebClientListener(undefined))
  const wss = new WebSocketServer({
    noServer: true,
    verifyClient: ({ req }: { req: IncomingMessage }, done: (allowed: boolean) => void) => {
      const entry = inst.getLocalEntry()
      if (!entry) {
        done(true)
        return
      }
      void entry.upgradeAllowed(req).then(done, () => done(false))
    }
  })
  server.on('upgrade', (req, socket, head) =>
    wss.handleUpgrade(req, socket, head, (ws) => ws.close())
  )
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r))
  const file = join(profile, 'local-entry', 'owner.json')
  const e: Entry = {
    profile,
    port,
    server,
    close: () =>
      new Promise<void>((r) => {
        server.closeAllConnections()
        server.close(() => r())
      }),
    owner: () => {
      try {
        return JSON.parse(readFileSync(file, 'utf8'))
      } catch {
        return null
      }
    },
    ownerRaw: () => (existsSync(file) ? readFileSync(file, 'utf8') : null),
    reset: () => {
      rmSync(join(profile, 'local-entry'), { recursive: true, force: true })
    },
    getLocalEntry: () => inst.getLocalEntry()
  }
  open.push(e)
  return e
}
const results: { name: string; ok: boolean; note?: string }[] = []
const note = (name: string, ok: boolean, n?: string): void => {
  results.push({ name, ok, note: n })
}

let crmServer: Server
const started = startCrm().then((s) => (crmServer = s))
afterAll(async () => {
  for (const e of open) {
    await e.close().catch(() => {})
  }
  await new Promise((r) => crmServer?.close(r))
  mkdirSync(`${ROOT}/logs`, { recursive: true })
  writeFileSync(`${ROOT}/logs/lim-results-build.json`, JSON.stringify(results, null, 1))
})

const NAME = 'pc.ts.net:19672'
const nameDoor = (l: string[]): string[] =>
  replace('Origin', `https://${NAME}`)(replace('Host', NAME)(l))
const OWNER_REC = JSON.stringify({
  version: 1,
  userId: 'u-amy',
  organizationId: 'o-1',
  displayName: 'Amy Made',
  confirmedAt: 1700000000000
})
const codeOf = (r: Reply): string | undefined => {
  try {
    return JSON.parse(r.body).code
  } catch {
    return undefined
  }
}

describe('limiter: counters per door', () => {
  it('unit: tries on one door never block or slow another; guesses per door stay limited', async () => {
    await started
    const { SignInLimiter } = await import('./local-entry-limiter')
    let t = 1_000_000
    const lim = new SignInLimiter(undefined, () => t)
    const wrong = (door: string, name = 'amy', lane = false): boolean => {
      const v = lim.begin(name, lane, door)
      if (v.allowed) {
        v.attempt.fail()
      }
      return v.allowed
    }
    for (let i = 0; i < 5; i += 1) {
      expect(wrong('name:a')).toBe(true)
    }
    expect(wrong('name:a')).toBe(false) // same name, same door: locked
    expect(wrong('name:b')).toBe(true) // another listed name
    expect(wrong('local')).toBe(true) // the computer itself
    expect(lim.begin('amy', false, 'local').allowed).toBe(true)
    // a flood of made-up names on one door slows only that door
    for (let i = 0; i < 40; i += 1) {
      wrong('name:a', `ghost-${i}`)
    }
    const slow = lim.begin('someone', false, 'name:a')
    const quick = lim.begin('someone', false, 'local')
    expect(slow.allowed && slow.delayMs > 0).toBe(true)
    expect(quick.allowed && quick.delayMs === 0).toBe(true)
    // the lane of the owner's name is per door too
    for (let i = 0; i < 5; i += 1) {
      wrong('name:a', 'owner', true)
    }
    expect(wrong('name:a', 'owner', true)).toBe(false)
    expect(wrong('local', 'owner', true)).toBe(true)
    // at most 8 doors are tracked; a ninth shares "other" with every later one
    for (let i = 0; i < 9; i += 1) {
      wrong(`name:d${i}`, 'zed')
    }
    for (let i = 0; i < 4; i += 1) {
      wrong('name:later1', 'zed2')
    }
    expect(wrong('name:later2', 'zed2')).toBe(true) // 5th try in the shared door
    expect(wrong('name:later3', 'zed2')).toBe(false) // shared door is now locked for that name
    // the window ends
    t += 16 * 60_000
    expect(wrong('name:a')).toBe(true)
  })

  it('integration: wrong tries on a listed name do not block the owner on the computer itself', async () => {
    const profile = seed2('door', { hosts: [NAME], strictHosts: true })
    const e = await reopen(profile, 19672)
    // the owner has signed in before (so the name is in the owner's lane), as on any computer in use
    expect((await raw(e.port, post(e.port, 'amy'))).status).toBe(200)
    let last = 0
    for (let i = 0; i < 7; i += 1) {
      const r = await raw(
        e.port,
        post(e.port, 'amy', nameDoor)
          .replace(ACCS.amy.pw, 'wrong-password')
          .replace(
            /Content-Length: \d+/,
            `Content-Length: ${Buffer.byteLength(BODY('amy').replace(ACCS.amy.pw, 'wrong-password'))}`
          )
      )
      last = r.status
    }
    expect(last).toBe(429) // the listed name is locked for that account name
    // the same account name on the computer itself still signs in at once
    const local = await raw(e.port, post(e.port, 'amy'))
    expect(local.status).toBe(200)
    expect(/set-cookie: orca_le_/i.test(local.head)).toBe(true)
    // remainder (documented): on the locked listed name the owner is refused for the window
    const sameName = await raw(e.port, post(e.port, 'amy', nameDoor))
    expect(sameName.status).toBe(429)
    expect(e.ownerRaw()).toBe(OWNER_REC)
    await e.close()
  })

  it('a session made on the computer itself is not good on a listed name', async () => {
    const profile = seed2('bind', { hosts: [NAME], strictHosts: true })
    const e = await reopen(profile, 19672)
    const r = await raw(e.port, post(e.port, 'amy'))
    expect(r.status).toBe(200)
    const handle = /orca_le_19672=([^;\s]+)/.exec(r.head)?.[1] as string
    const probe = (host: string, cookieName: string): Promise<Reply> =>
      raw(
        e.port,
        `GET /orca-auth/profile HTTP/1.1\r\nHost: ${host}\r\nCookie: ${cookieName}=${handle}\r\nX-Orca-Entry-Bind: ${'b'.repeat(43)}\r\nConnection: close\r\n\r\n`
      )
    expect((await probe('127.0.0.1:19672', 'orca_le_19672')).status).toBe(200) // signed-in browsers stay signed in
    expect((await probe('localhost:19672', 'orca_le_19672')).status).toBe(200)
    expect((await probe(NAME, '__Host-orca_le_19672')).status).toBe(401) // the same handle replayed on a listed name
    await e.close()
  })
})

function seed2(tag: string, cfg: object): string {
  const profile = `${RUN}/${tag}-${randomBytes(3).toString('hex')}`
  mkdirSync(join(profile, 'local-entry'), { recursive: true })
  writeFileSync(
    join(profile, 'crm-entry.json'),
    JSON.stringify({ crmUrl: `http://127.0.0.1:${CRM_PORT}`, ...cfg })
  )
  writeFileSync(join(profile, 'local-entry', 'owner.json'), OWNER_REC)
  return profile
}
void codeOf

// Helpers of the copied rig that this file does not need.
void [without, add, note, startEntry]
