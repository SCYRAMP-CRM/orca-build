import type { LocalEntry } from './local-entry'
import { writeOwner, oldFormat } from './local-entry-owner.test-support'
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
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it, vi } from 'vitest'

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 })

const ROOT = join(tmpdir(), 'orca-i310-fix').replaceAll('\\', '/')
const RUN = `${ROOT}/run`
const CRM_PORT = 19660
const PORT = 19661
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
  writeFileSync(`${ROOT}/logs/state-results-build.json`, JSON.stringify(results, null, 1))
})

import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync as mk, statSync, readdirSync as ls, writeFileSync as wf } from 'node:fs'

const NODE = process.execPath
const STORE_URL = pathToFileURL(
  `${process.cwd().replaceAll('\\', '/')}/src/main/runtime/rpc/transports/websocket/local-entry/local-entry-owner-store.ts`
).href
const OWNER_CMD = `${process.cwd().replaceAll('\\', '/')}/config/scripts/local-entry/local-entry-owner.mjs`
const codeOf = (r: Reply): string | undefined => {
  try {
    return JSON.parse(r.body).code
  } catch {
    return undefined
  }
}
const cookieOf = (r: Reply): string | null =>
  /set-cookie: (orca_le_[^=]+=[^;\s]+)/i.exec(r.head)?.[1] ?? null
const BIND = 'b'.repeat(43)
const signIn = (e: Entry, u: string, mut?: (l: string[]) => string[]): Promise<Reply> =>
  raw(e.port, post(e.port, u, mut))
const getProfile = (e: Entry, cookie: string | null): Promise<Reply> =>
  raw(
    e.port,
    `GET /orca-auth/profile HTTP/1.1\r\nHost: 127.0.0.1:${e.port}\r\n${cookie ? `Cookie: ${cookie}\r\n` : ''}X-Orca-Entry-Bind: ${BIND}\r\nConnection: close\r\n\r\n`
  )
const signOut = (e: Entry, cookie: string): Promise<Reply> =>
  raw(
    e.port,
    `POST /orca-crm/sign-out HTTP/1.1\r\nHost: 127.0.0.1:${e.port}\r\nOrigin: http://127.0.0.1:${e.port}\r\nCookie: ${cookie}\r\nX-Orca-Entry-Bind: ${BIND}\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}`
  )
const ownerCmd = (args: string[]): { out: string; err: string; code: number | null } => {
  const r = spawnSync(NODE, [OWNER_CMD, ...args], { encoding: 'utf8', timeout: 20000 })
  return { out: r.stdout, err: r.stderr, code: r.status }
}
describe('part 2: no order of events replaces the owner or lets a second account in', () => {
  // The fixture restarts real loopback servers and waits for each sign-in request and shutdown.
  it('simultaneous first sign-ins of different accounts: exactly one winner (10 rounds, 12 requests each)', async () => {
    await started
    crm.delayMs = 40
    const users = [
      'amy',
      'ben',
      'cat',
      'amy2',
      'noname',
      'amy',
      'ben',
      'cat',
      'amy2',
      'noname',
      'amy',
      'ben'
    ]
    for (let round = 0; round < 10; round += 1) {
      const e = await startEntry(`race${round}`)
      const replies = await Promise.all(users.map((u) => signIn(e, u)))
      const winners = new Set(
        users.filter((_, i) => replies[i].status === 200).map((u) => `${ACCS[u].id}/${ACCS[u].org}`)
      )
      const o = e.owner()
      const okAll =
        winners.size === 1 &&
        o !== null &&
        winners.has(`${o.userId}/${o.organizationId}`) &&
        replies.every(
          (r, i) =>
            (r.status === 200) ===
            (`${ACCS[users[i]].id}/${ACCS[users[i]].org}` === `${o.userId}/${o.organizationId}`)
        )
      note(`race round ${round}`, okAll, `winners ${winners.size}`)
      expect.soft(okAll, `round ${round}`).toBe(true)
    }
    crm.delayMs = 0
  }, 240_000)

  // The test starts 24 child processes in each round and races the separate owner command.
  it('multi-process: 24 processes claim at the same instant, 8 rounds, plus the confirm command racing', async () => {
    for (let round = 0; round < 8; round += 1) {
      const profile = `${RUN}/mp${round}-${randomBytes(2).toString('hex')}`
      mk(profile, { recursive: true })
      const withConfirm = round % 2 === 0
      if (withConfirm) {
        mk(join(profile, 'local-entry'), { recursive: true })
        wf(
          join(profile, 'local-entry', 'pending.json'),
          JSON.stringify({
            version: 1,
            accounts: [
              {
                userId: 'u-conf',
                organizationId: 'o-1',
                displayName: 'Conf Made',
                at: statSync(profile).mtimeMs
              }
            ]
          })
        )
      }
      // Children in separate processes share the creation time of this fresh profile.
      const startAt = statSync(profile).mtimeMs + 3500
      const kids = Array.from(
        { length: 24 },
        (_, i) =>
          new Promise<string>((res) => {
            const c = spawn(NODE, [
              '--experimental-transform-types',
              '--no-warnings',
              fileURLToPath(new URL('./i310-fix.claimer.mjs', import.meta.url)),
              STORE_URL,
              profile,
              `u-${i}`,
              'o-1',
              String(startAt)
            ])
            let out = ''
            c.stdout.on('data', (d) => (out += d))
            c.on('close', () => res(out.trim()))
          })
      )
      if (withConfirm) {
        kids.push(
          new Promise<string>((res) => {
            setTimeout(() => {
              const c = spawn(NODE, [OWNER_CMD, 'confirm', '--profile', profile, '--pick', '1'])
              let out = ''
              c.stdout.on('data', (d) => (out += d))
              c.on('close', (code) => res(code === 0 ? 'confirm-claimed' : 'confirm-refused'))
            }, 3300)
          })
        )
      }
      const outs = await Promise.all(kids)
      const claimed = outs.filter((o) => o === 'claimed' || o === 'confirm-claimed').length
      let valid = false
      try {
        const j = JSON.parse(readFileSync(join(profile, 'local-entry', 'owner.json'), 'utf8'))
        valid =
          typeof j.userId === 'string' &&
          typeof j.organizationId === 'string' &&
          typeof j.confirmedAt === 'number'
      } catch {
        valid = false
      }
      const leftovers = ls(join(profile, 'local-entry')).filter((f) => f.endsWith('.claim'))
      note(
        `multi-process round ${round}${withConfirm ? ' (+confirm)' : ''}`,
        claimed === 1 && valid && leftovers.length === 0,
        `claimed ${claimed}, errors ${outs.filter((o) => o.startsWith('error')).length}, leftovers ${leftovers.length}`
      )
      expect.soft(claimed, `round ${round}`).toBe(1)
      expect.soft(valid).toBe(true)
      expect.soft(leftovers.length).toBe(0)
    }
  }, 240_000)

  // The fixture restarts real loopback servers and waits for each sign-in request and shutdown.
  it('sign out and in, restart, second account, avatar: the owner is never replaced', async () => {
    const e = await startEntry('life')
    const a1 = await signIn(e, 'amy')
    const c1 = cookieOf(a1)
    expect(a1.status).toBe(200)
    const before = e.ownerRaw()
    const p = await getProfile(e, c1)
    const prof = JSON.parse(p.body)
    note(
      'avatar/profile answers name and initials after the claim',
      p.status === 200 && typeof prof.displayName === 'string' && typeof prof.initials === 'string',
      `keys ${Object.keys(prof).join(',')}`
    )
    expect(p.status).toBe(200)
    const out = await signOut(e, c1!)
    expect(out.status).toBe(200)
    expect((await getProfile(e, c1)).status).toBe(401)
    expect((await signIn(e, 'ben')).status).toBe(403)
    expect(codeOf(await signIn(e, 'amy2'))).toBe('not_owner')
    expect(codeOf(await signIn(e, 'cat'))).toBe('not_owner')
    expect((await signIn(e, 'amy')).status).toBe(200)
    note('owner file byte-identical after sign out/in and refusals', e.ownerRaw() === before)
    expect(e.ownerRaw()).toBe(before)
    const profile = e.profile
    await e.close()
    const e2 = await reopen(profile)
    expect(e2.ownerRaw()).toBe(before)
    expect(codeOf(await signIn(e2, 'ben'))).toBe('not_owner')
    expect((await signIn(e2, 'amy')).status).toBe(200)
    expect(e2.ownerRaw()).toBe(before)
    note('restart keeps owner, second account refused', true)
  }, 120_000)

  it('claim, then the session cannot be stored: the claim is taken back; the claimant never got in', async () => {
    const e = await startEntry('sessfail')
    mk(join(e.profile, 'local-entry', 'sessions.json'), { recursive: true })
    const r = await signIn(e, 'amy')
    const left = ls(join(e.profile, 'local-entry'))
    note(
      'session store failure: answer is an error and no cookie',
      r.status === 500 && cookieOf(r) === null,
      `status ${r.status}`
    )
    note('session store failure: claim taken back', e.owner() === null)
    note('session store failure: leftover files', true, left.join(','))
    expect(cookieOf(r)).toBeNull()
    expect(e.owner()).toBeNull()
    rmSync(join(e.profile, 'local-entry', 'sessions.json'), { recursive: true, force: true })
    // after the failure a different account may claim: nobody had been admitted
    const b = await signIn(e, 'ben')
    expect(b.status).toBe(200)
    expect(e.owner()?.userId).toBe('u-ben')
    expect(codeOf(await signIn(e, 'amy'))).toBe('not_owner')
  })

  it('claim, then the lane file cannot be written (lane.add throws outside the try): is the claim left behind?', async () => {
    const e = await startEntry('lanefail')
    mk(join(e.profile, 'local-entry', 'lane.json'), { recursive: true })
    const r = await signIn(e, 'amy')
    const stays = e.owner() !== null
    note(
      'lane failure: 500 and no cookie',
      r.status === 500 && cookieOf(r) === null,
      `status ${r.status}`
    )
    note('FAULT 3 fixed: lane.add failure takes the claim back', !stays, `owner recorded: ${stays}`)
    console.log(`LANE-FAILURE status=${r.status} claimStays=${stays}`)
    expect(cookieOf(r)).toBeNull()
    expect(stays).toBe(false)
    rmSync(join(e.profile, 'local-entry', 'lane.json'), { recursive: true, force: true })
    expect((await signIn(e, 'ben')).status).toBe(200)
  })

  it('a leftover temp claim file and a crash between claim and session are harmless', async () => {
    const e = await startEntry('crash')
    mk(join(e.profile, 'local-entry'), { recursive: true })
    wf(
      join(e.profile, 'local-entry', 'owner.json.deadbeef.claim'),
      JSON.stringify({ userId: 'u-ben', organizationId: 'o-1', displayName: 'x', confirmedAt: 1 })
    )
    expect((await signIn(e, 'amy')).status).toBe(200)
    expect(e.owner()?.userId).toBe('u-amy')
    // claim made, no session ever (simulated by removing sessions.json): the owner signs in again, the other is refused
    rmSync(join(e.profile, 'local-entry', 'sessions.json'), { force: true })
    expect(codeOf(await signIn(e, 'ben'))).toBe('not_owner')
    expect((await signIn(e, 'amy')).status).toBe(200)
    note(
      'leftover .claim file in the folder',
      true,
      ls(join(e.profile, 'local-entry'))
        .filter((f) => f.endsWith('.claim'))
        .join(',')
    )
  })

  const damaged: [string, string][] = [
    ['empty', ''],
    ['half json', '{"userId":"u-amy",'],
    ['null', 'null'],
    ['array', '[]'],
    ['missing confirmedAt', '{"userId":"u-amy","organizationId":"o-1","displayName":"Amy Made"}'],
    ['number ids', '{"userId":1,"organizationId":2,"displayName":"a","confirmedAt":1}'],
    ['binary', '\u0000\u0001\u0002\ufffd'],
    [
      'confirmedAt string',
      '{"userId":"u-amy","organizationId":"o-1","displayName":"Amy Made","confirmedAt":"1"}'
    ]
  ]
  // The fixture restarts real loopback servers and waits for each sign-in request and shutdown.
  it('a damaged owner record refuses everybody, even a truly local first sign-in, and is left alone', async () => {
    const e = await startEntry('dmg')
    for (const [name, text] of damaged) {
      writeOwner(e.profile, text)
      for (const u of ['amy', 'ben']) {
        const r = await signIn(e, u)
        const ok = r.status === 403 && codeOf(r) === 'owner_unreadable' && e.ownerRaw() === text
        note(`damaged "${name}" refuses ${u}`, ok, `status ${r.status} ${codeOf(r)}`)
        expect.soft(ok, `${name}/${u}`).toBe(true)
      }
    }
    // a folder in place of the file
    e.reset()
    mk(join(e.profile, 'local-entry', 'owner.json'), { recursive: true })
    const r = await signIn(e, 'amy')
    note(
      'owner.json is a folder: refused',
      codeOf(r) === 'owner_unreadable',
      `${r.status} ${codeOf(r)}`
    )
    expect(codeOf(r)).toBe('owner_unreadable')
    expect(statSync(join(e.profile, 'local-entry', 'owner.json')).isDirectory()).toBe(true)
  }, 120_000)

  it('deleting the owner file with a live session: the session ends; a later local sign-in may claim (by design)', async () => {
    const e = await startEntry('del')
    const a = await signIn(e, 'amy')
    const c = cookieOf(a)
    expect((await getProfile(e, c)).status).toBe(200)
    rmSync(join(e.profile, 'local-entry', 'owner.json'))
    note(
      'session of a vanished owner record is not honoured',
      (await getProfile(e, c)).status === 401
    )
    expect((await getProfile(e, c)).status).toBe(401)
    const b = await signIn(e, 'ben')
    note(
      'after deletion the next local sign-in claims (file deletion needs local file access)',
      b.status === 200 && e.owner()?.userId === 'u-ben'
    )
    expect(b.status).toBe(200)
  })
})

describe('part 3: the CRM must say yes first; the right user and organisation are stored', () => {
  // The fixture restarts real loopback servers and waits for each sign-in request and shutdown.
  it('no claim unless the CRM accepts login, identity and organisation', async () => {
    const modes: [string, string, string][] = [
      ['wrong password', 'normal', 'badpw'],
      ['unknown user', 'normal', 'nobody'],
      ['CRM down', 'down', 'amy'],
      ['login ok but who-am-I refused', 'me401', 'amy'],
      ['no organisation', 'org404', 'amy'],
      ['organisation answer for another user', 'orgmismatch', 'amy'],
      ['no session cookie from CRM', 'nocookie', 'amy'],
      ['platform administrator', 'normal', 'adm']
    ]
    const e = await startEntry('crm')
    for (const [name, mode, user] of modes) {
      crm.mode = mode
      e.reset()
      const text =
        user === 'badpw'
          ? (() => {
              const b = JSON.stringify({
                username: 'amy',
                password: 'wrong-wrong-wrong',
                bindHash: BIND_HASH
              })
              return `POST /orca-crm/sign-in HTTP/1.1\r\nHost: 127.0.0.1:${e.port}\r\nOrigin: http://127.0.0.1:${e.port}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(b)}\r\nConnection: close\r\n\r\n${b}`
            })()
          : user === 'nobody'
            ? post(e.port, 'nobody')
            : post(e.port, user)
      const r = await raw(e.port, text)
      const ok = e.owner() === null && cookieOf(r) === null && r.status >= 400
      note(`CRM says no: ${name}`, ok, `status ${r.status} ${codeOf(r)}`)
      expect.soft(ok, name).toBe(true)
    }
    crm.mode = 'normal'
  }, 120_000)

  it('the stored user and organisation are the CRM answer, not the request', async () => {
    // the request names organisation o-1 (listed) but the CRM says o-2: the request's word counts for nothing
    const e0 = await startEntry('ident0')
    const inj = JSON.stringify({
      username: 'cat',
      password: ACCS.cat.pw,
      bindHash: BIND_HASH,
      organizationId: 'o-1'
    })
    const r0 = await raw(
      e0.port,
      `POST /orca-crm/sign-in HTTP/1.1\r\nHost: 127.0.0.1:${e0.port}\r\nOrigin: http://127.0.0.1:${e0.port}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(inj)}\r\nConnection: close\r\n\r\n${inj}`
    )
    note(
      'a request naming a listed organisation does not make the CRM answer o-2 listed',
      e0.owner() === null && r0.status === 403,
      `status ${r0.status}`
    )
    expect(e0.owner()).toBeNull()
    await e0.close()
    const e = await startEntry('ident', { claimOrganizations: ['o-2'] })
    const body = JSON.stringify({
      username: 'cat',
      password: ACCS.cat.pw,
      bindHash: BIND_HASH,
      userId: 'u-ben',
      organizationId: 'o-1',
      identity: { userId: 'u-ben' },
      displayName: 'Injected'
    })
    const text = `POST /orca-crm/sign-in HTTP/1.1\r\nHost: 127.0.0.1:${e.port}\r\nOrigin: http://127.0.0.1:${e.port}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`
    const r = await raw(e.port, text)
    const o = e.owner()
    note(
      'stored identity = CRM identity of the account that signed in',
      r.status === 200 &&
        o?.userId === 'u-cat' &&
        o?.organizationId === 'o-2' &&
        o?.displayName === 'Cat Made',
      JSON.stringify(Object.keys(o ?? {}))
    )
    expect(o?.userId).toBe('u-cat')
    expect(o?.organizationId).toBe('o-2')
    expect(o?.displayName).toBe('Cat Made')
    // same user id in another organisation is another identity
    expect(codeOf(await signIn(e, 'amy2'))).toBe('not_owner')
  })
})

describe('part 4: secrets in logs, pages and answers', () => {
  it('no password, CRM cookie, e-mail or account id in the claim log line, the answers or the owner command output', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {})
    const e = await startEntry('sec')
    const seen: string[] = []
    const rs = [
      await signIn(e, 'noname'),
      await signIn(e, 'amy'),
      await signIn(e, 'amy', without('Origin')),
      await signIn(e, 'noname')
    ]
    for (const r of rs) {
      seen.push(r.head, r.body)
    }
    const prof = await getProfile(e, cookieOf(rs[0]))
    seen.push(prof.body)
    const logged = [...warn.mock.calls, ...logs.mock.calls].map((c) => c.join(' ')).join('\n')
    warn.mockRestore()
    logs.mockRestore()
    const crmToken = [...tokens.keys()]
    const secrets = [
      ACCS.noname.pw,
      ACCS.amy.pw,
      'made-up-person@example.invalid',
      'u-mail',
      'u-amy',
      'o-1',
      ...crmToken
    ]
    const leakIn = (label: string, text: string): string[] =>
      secrets
        .filter((s) => text.includes(s))
        .map(
          (s) =>
            `${label}: ${s === 'made-up-person@example.invalid' ? 'email' : s.length > 12 ? 'secret' : s}`
        )
    const leaks = [
      ...leakIn('log', logged),
      ...leakIn('answers', seen.filter((t) => !t.includes('"displayName"')).join('\n'))
    ]
    note(
      'claim log line has no secret',
      leakIn('log', logged).length === 0,
      logged
        .split('\n')
        .filter((l) => l.includes('claimed'))
        .join('|')
    )
    note(
      'error answers have no secret',
      leakIn('answers', seen.filter((t) => !t.includes('"displayName"')).join('\n')).length === 0
    )
    expect(leaks).toEqual([])
    // the profile page (to the signed-in owner only) shows a display name: for an account without a name that is the e-mail
    note(
      'FINDING? display name falls back to the e-mail and is stored and shown',
      prof.body.includes('made-up-person@example.invalid') ||
        (e.ownerRaw() ?? '').includes('made-up-person@example.invalid'),
      `owner.json holds displayName; profile body: ${prof.body
        .replace(/made-up-person@example.invalid/g, '<email>')
        .slice(0, 160)}`
    )
    // the owner command never prints ids or the e-mail
    const st = ownerCmd(['status', '--profile', e.profile])
    note(
      'owner command status prints no id/e-mail',
      !/u-mail|o-1|made-up-person/.test(st.out + st.err),
      st.out.trim()
    )
    expect(st.out + st.err).not.toMatch(/u-mail|o-1|made-up-person/)
  })
})

describe('part 5: what worked before still works', () => {
  it('an owner record in the old format is honoured: owner in, others out, file untouched', async () => {
    const e = await startEntry('old')
    const old = oldFormat(ACCS.ben)
    writeOwner(e.profile, old)
    expect((await signIn(e, 'amy')).status).toBe(403)
    const b = await signIn(e, 'ben')
    expect(b.status).toBe(200)
    expect(e.ownerRaw()).toBe(old)
    expect((await getProfile(e, cookieOf(b))).status).toBe(200)
    // with a BOM, as a Windows editor would save it
    e.reset()
    writeOwner(e.profile, `\uFEFF${old}`)
    expect((await signIn(e, 'ben')).status).toBe(200)
    note('old-format owner record (also with BOM) honoured', true)
  })

  it('a non-local request with an existing owner still signs in (tailnet-style Host, forwarded headers)', async () => {
    const e = await startEntry('oldfwd')
    writeOwner(e.profile, oldFormat(ACCS.amy))
    const r = await signIn(e, 'amy', add('X-Forwarded-For: 100.64.0.9'))
    note(
      'owner sign-in through a forwarder still works (claim rule only applies with no owner)',
      r.status === 200,
      `status ${r.status}`
    )
    expect(r.status).toBe(200)
  })

  it('the update door (Build button) still answers without a sign-in and writes no owner', async () => {
    const e = await startEntry('upd')
    const body = '{}'
    const r = await raw(
      e.port,
      `POST /orca-update?action=status HTTP/1.1\r\nHost: 127.0.0.1:${e.port}\r\nOrigin: http://127.0.0.1:${e.port}\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n${body}`
    )
    note(
      'orca-update answers without sign-in (not 401) and claims nothing',
      r.status !== 401 && e.owner() === null,
      `status ${r.status} ${codeOf(r)}`
    )
    expect(r.status).not.toBe(401)
    expect(e.owner()).toBeNull()
  })

  // The fixture restarts real loopback servers and waits for each sign-in request and shutdown.
  it('the owner command: status / confirm / forget on a real process', async () => {
    const e = await startEntry('cmd')
    e.reset()
    const none = ownerCmd(['status', '--profile', e.profile])
    note('status with no owner', /No owner is recorded/.test(none.out), none.out.trim())
    // confirm with an entry listed by an older version
    mk(join(e.profile, 'local-entry'), { recursive: true })
    wf(
      join(e.profile, 'local-entry', 'pending.json'),
      JSON.stringify({
        version: 1,
        accounts: [
          {
            userId: 'u-ben',
            organizationId: 'o-1',
            displayName: 'Ben Made',
            at: statSync(e.profile).mtimeMs
          }
        ]
      })
    )
    const c = ownerCmd(['confirm', '--profile', e.profile, '--pick', '1'])
    note(
      'confirm records the listed account',
      c.code === 0 && e.owner()?.userId === 'u-ben',
      c.out.trim()
    )
    const old = e.ownerRaw()
    const c2 = ownerCmd(['confirm', '--profile', e.profile, '--pick', '1'])
    note('confirm never replaces an owner', c2.code === 1 && e.ownerRaw() === old, c2.err.trim())
    const st = ownerCmd(['status', '--profile', e.profile])
    note(
      'status with owner shows a name only',
      /Owner: Ben Made\./.test(st.out) && !/u-ben/.test(st.out),
      st.out.trim()
    )
    // the server honours a confirmed owner at once
    expect(codeOf(await signIn(e, 'amy'))).toBe('not_owner')
    expect((await signIn(e, 'ben')).status).toBe(200)
    // damaged
    writeOwner(e.profile, '{')
    const d = ownerCmd(['status', '--profile', e.profile])
    note('status with damaged record', /damaged/.test(d.out), d.out.trim())
    const dc = ownerCmd(['confirm', '--profile', e.profile, '--pick', '1'])
    note(
      'confirm over a damaged record refuses',
      dc.code === 1 && e.ownerRaw() === '{',
      dc.err.trim()
    )
    const f = ownerCmd(['forget', '--profile', e.profile])
    note('forget removes a damaged record', f.code === 0 && e.ownerRaw() === null, f.out.trim())
    const after = await signIn(e, 'amy')
    note(
      'after forget the next local sign-in is the owner',
      after.status === 200 && e.owner()?.userId === 'u-amy'
    )
    expect(after.status).toBe(200)
    // the confirm of an old pending entry older than an hour
    e.reset()
    mk(join(e.profile, 'local-entry'), { recursive: true })
    wf(
      join(e.profile, 'local-entry', 'pending.json'),
      JSON.stringify({
        version: 1,
        accounts: [
          {
            userId: 'u-ben',
            organizationId: 'o-1',
            displayName: 'Ben Made',
            at: 1750000000000
          }
        ]
      })
    )
    const stale = ownerCmd(['confirm', '--profile', e.profile, '--pick', '1'])
    note(
      'confirm ignores a listing older than an hour',
      stale.code === 1 && e.owner() === null,
      stale.err.trim()
    )
    expect(stale.code).toBe(1)
  }, 120_000)
})

// Helper of the copied rig that this file does not need.
void replace
