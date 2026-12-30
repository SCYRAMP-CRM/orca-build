import type { LocalEntry } from './local-entry'
import type { IncomingMessage } from 'node:http'
// Item 310 fix tests. The rig and the attack matrix are copied from the independent check (i310-check, not changed there) and
// adapted: the claim setting is in the settings file and the expectation for raw forwards and strangers is turned round.
// Real listener wiring, real sockets on 127.0.0.1 (ports 19650-19674 only), a made-up CRM, random passwords kept in memory.
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 })

const ROOT = join(tmpdir(), 'orca-i310-fix').replaceAll('\\', '/')
const RUN = `${ROOT}/run`
const CRM_PORT = 19670
const PORT = 19671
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
  writeFileSync(`${ROOT}/logs/fix-results-build.json`, JSON.stringify(results, null, 1))
})

const OWNER_CMD = `${process.cwd().replaceAll('\\', '/')}/config/scripts/local-entry/local-entry-owner.mjs`
const cmd = (...args: string[]): { out: string; err: string; code: number | null } => {
  const r = spawnSync(process.execPath, [OWNER_CMD, ...args], { encoding: 'utf8', timeout: 20000 })
  return { out: r.stdout, err: r.stderr, code: r.status }
}
const signIn = (e: Entry, u: string, mut?: (l: string[]) => string[]): Promise<Reply> =>
  raw(e.port, post(e.port, u, mut))
const codeOf = (r: Reply): string | undefined => {
  try {
    return JSON.parse(r.body).code
  } catch {
    return undefined
  }
}
/** A profile folder prepared before the server starts: settings file and whatever `prepare` puts in it. */
function seed(tag: string, cfg: object, prepare: (profile: string) => void = () => {}): string {
  const profile = `${RUN}/${tag}-${randomBytes(3).toString('hex')}`
  mkdirSync(profile, { recursive: true })
  writeFileSync(
    join(profile, 'crm-entry.json'),
    JSON.stringify({ crmUrl: `http://127.0.0.1:${CRM_PORT}`, ...cfg })
  )
  prepare(profile)
  return profile
}
const OLD_RECORD = JSON.stringify({
  version: 1,
  userId: 'u-amy',
  organizationId: 'o-1',
  displayName: 'Amy Made',
  confirmedAt: 1700000000000
})

describe('fix 1+2: a computer with no owner is claimed only by a named organisation', () => {
  it('parseClaimOrganizations: missing, empty and damaged mean nobody', async () => {
    await started
    const { parseClaimOrganizations } = await import('./local-entry-http')
    const state = (raw: unknown): string => parseClaimOrganizations(raw).state
    expect(state(undefined)).toBe('off')
    expect(state(null)).toBe('off')
    expect(state([])).toBe('off')
    expect(parseClaimOrganizations(['o-1', 'o-2'])).toEqual({ state: 'set', ids: ['o-1', 'o-2'] })
    for (const bad of [
      'o-1',
      5,
      {},
      [''],
      [' '],
      ['a b'],
      ['o-1', 7],
      [null],
      ['x'.repeat(129)],
      ['a\nb'],
      Array.from({ length: 21 }, (_, i) => `o-${i}`)
    ]) {
      expect(parseClaimOrganizations(bad), JSON.stringify(bad)).toEqual({
        state: 'damaged',
        ids: []
      })
    }
    expect(parseClaimOrganizations(Array.from({ length: 20 }, (_, i) => `o-${i}`)).state).toBe(
      'set'
    )
  })

  it('no setting: nobody claims, the answer says plainly that the computer is not set up, nothing is written', async () => {
    const e = await startEntry('noset', { claimOrganizations: undefined })
    const r = await signIn(e, 'amy')
    expect(r.status).toBe(403)
    expect(codeOf(r)).toBe('not_set_up')
    expect(/set-cookie/i.test(r.head)).toBe(false)
    expect(e.owner()).toBeNull()
    expect(existsSync(join(e.profile, 'local-entry', 'sessions.json'))).toBe(false)
    // the owner command says so, without any id
    const s = cmd('status', '--profile', e.profile)
    expect(s.out).toContain('Claiming: not set up')
    expect(s.out).not.toMatch(/o-1|u-amy/)
    await e.close()
  })

  it('a named organisation claims and opens at once; a stranger organisation is told the same plain answer', async () => {
    const e = await startEntry('named', { claimOrganizations: ['o-1'] })
    const lines: string[] = []
    const cat = await signIn(e, 'cat')
    expect(cat.status).toBe(403)
    expect(codeOf(cat)).toBe('not_set_up')
    expect(e.owner()).toBeNull()
    const amy = await signIn(e, 'amy')
    expect(amy.status).toBe(200)
    expect(e.owner()?.userId).toBe('u-amy')
    const raw = JSON.parse(e.ownerRaw() as string) as Record<string, unknown>
    expect(typeof raw.claimId).toBe('string')
    // a second account of the named organisation is refused once there is an owner, and the stranger still gets not_owner
    expect(codeOf(await signIn(e, 'ben'))).toBe('not_owner')
    expect(codeOf(await signIn(e, 'cat'))).toBe('not_owner')
    const s = cmd('status', '--profile', e.profile)
    expect(s.out).toContain('Claiming: set up for 1 organisation')
    expect(s.out).not.toMatch(/o-1|u-amy|u-ben/)
    void lines
    await e.close()
  })

  it('THE LIVE PC: a recorded owner and a settings file with no new key behave exactly as before', async () => {
    const profile = seed(
      'livepc',
      { claimOrganizations: undefined, hosts: [], strictHosts: false },
      (p) => {
        mkdirSync(join(p, 'local-entry'), { recursive: true })
        writeFileSync(join(p, 'local-entry', 'owner.json'), OLD_RECORD)
      }
    )
    const settingsBefore = readFileSync(join(profile, 'crm-entry.json'), 'utf8')
    const e = await reopen(profile)
    const owner = await signIn(e, 'amy')
    expect(owner.status).toBe(200)
    expect(/set-cookie: orca_le_/i.test(owner.head)).toBe(true)
    // through a forwarder header: an owner still gets in (the claim rule applies only with no owner)
    expect((await signIn(e, 'amy', (l) => [...l, 'X-Forwarded-For: 100.64.0.9'])).status).toBe(200)
    // another account of the same organisation, and a stranger
    expect(codeOf(await signIn(e, 'ben'))).toBe('not_owner')
    expect(codeOf(await signIn(e, 'cat'))).toBe('not_owner')
    expect(e.ownerRaw()).toBe(OLD_RECORD)
    expect(readFileSync(join(profile, 'crm-entry.json'), 'utf8')).toBe(settingsBefore)
    const s = cmd('status', '--profile', profile)
    expect(s.out).toContain('Owner: Amy Made')
    await e.close()
    // after a restart: the same
    const e2 = await reopen(profile)
    expect((await signIn(e2, 'amy')).status).toBe(200)
    expect(e2.ownerRaw()).toBe(OLD_RECORD)
    await e2.close()
  })

  it('a damaged setting (wrong type, a bad entry) claims nothing; an owner is still fine', async () => {
    for (const bad of ['o-1', [''], ['o-1', 3], ['o 1']]) {
      const e = await startEntry('dmgset', { claimOrganizations: bad })
      const r = await signIn(e, 'amy')
      expect(codeOf(r), JSON.stringify(bad)).toBe('not_set_up')
      expect(e.owner()).toBeNull()
      expect(cmd('status', '--profile', e.profile).out).toMatch(/damaged|not set up/)
      await e.close()
    }
  })
})

describe('faults 3, 4, 6, 7', () => {
  it('fault 3: lane.json cannot be written -> 500, no cookie, the claim is taken back', async () => {
    const e = await startEntry('lane3')
    mkdirSync(join(e.profile, 'local-entry', 'lane.json'), { recursive: true })
    const r = await signIn(e, 'amy')
    expect(r.status).toBe(500)
    expect(/set-cookie/i.test(r.head)).toBe(false)
    expect(e.owner()).toBeNull()
    rmSync(join(e.profile, 'local-entry', 'lane.json'), { recursive: true, force: true })
    expect((await signIn(e, 'ben')).status).toBe(200)
    expect(e.owner()?.userId).toBe('u-ben')
    await e.close()
  })

  it('fault 3, recorded owner: the same lane failure leaves the owner record alone', async () => {
    const profile = seed('lane3o', {}, (p) => {
      mkdirSync(join(p, 'local-entry', 'lane.json'), { recursive: true })
      writeFileSync(join(p, 'local-entry', 'owner.json'), OLD_RECORD)
    })
    const e = await reopen(profile)
    expect((await signIn(e, 'amy')).status).toBe(500)
    expect(e.ownerRaw()).toBe(OLD_RECORD)
    await e.close()
  })

  it("fault 4: only this feature's stale files, matching the exact names and older than a minute, go at start", async () => {
    const old = new Date(Date.UTC(2020, 0, 1))
    const names = {
      staleClaim: 'owner.json.aabbccddeeff.claim',
      staleCmdClaim: 'owner.json.4242.claim',
      staleSessions: 'sessions.json.01234567.tmp',
      staleLane: 'lane.json.tmp',
      staleKey: 'lane.key.tmp',
      // must stay
      wrongHexLength: 'owner.json.deadbeef.claim',
      notHex: 'owner.json.gabbccddeeff.claim',
      other: 'notes.claim',
      otherTmp: 'whatever.tmp',
      ownerLike: 'owner.json.aabbccddeeff.claim.bak',
      sessionsReal: 'sessions.json',
      dirNamedLikeIt: 'owner.json.ffeeddccbbaa.claim'
    }
    const profile = seed('stale', {}, (p) => {
      const dir = join(p, 'local-entry')
      mkdirSync(dir, { recursive: true })
      for (const [key, name] of Object.entries(names)) {
        if (key === 'dirNamedLikeIt') {
          mkdirSync(join(dir, name))
          utimesSync(join(dir, name), old, old)
        } else {
          writeFileSync(join(dir, name), 'x')
          if (key.startsWith('stale')) {
            utimesSync(join(dir, name), old, old)
          }
        }
      }
      writeFileSync(join(dir, 'owner.json.112233445566.claim'), 'fresh claim of another process')
      writeFileSync(join(p, 'owner.json.aabbccddeeff.claim'), 'outside its folder')
      utimesSync(join(p, 'owner.json.aabbccddeeff.claim'), old, old)
    })
    const e = await reopen(profile)
    // the server creates its entry within five seconds of starting (attachLocalEntryRuntime); the first request does too
    await e.getLocalEntry()?.cleanup
    const have = (n: string): boolean => existsSync(join(profile, 'local-entry', n))
    for (const key of [
      'staleClaim',
      'staleCmdClaim',
      'staleSessions',
      'staleLane',
      'staleKey'
    ] as const) {
      expect(have(names[key]), key).toBe(false)
    }
    for (const key of [
      'wrongHexLength',
      'notHex',
      'other',
      'otherTmp',
      'ownerLike',
      'dirNamedLikeIt'
    ] as const) {
      expect(have(names[key]), key).toBe(true)
    }
    expect(have('owner.json.112233445566.claim')).toBe(true) // fresh: a claim in progress elsewhere
    expect(existsSync(join(profile, 'owner.json.aabbccddeeff.claim'))).toBe(true) // outside its own folder
    expect(have('sessions.json')).toBe(true)
    await e.close()
  })

  it('fault 6: unclaim removes only the record that request wrote', async () => {
    const { OwnerStore } = await import('./local-entry-store')
    const dir = `${RUN}/unclaim-${randomBytes(3).toString('hex')}`
    mkdirSync(dir, { recursive: true })
    const store = new OwnerStore(dir)
    const id = { userId: 'u-amy', organizationId: 'o-1', displayName: 'Amy Made' }
    const mine = await store.claimRecord(id, 5)
    expect(mine.result).toBe('claimed')
    const record = (mine as { record: string }).record
    // between the read and the remove: forget, then the same user id and organisation claims again in another request
    rmSync(join(dir, 'local-entry', 'owner.json'))
    const theirs = await store.claimRecord(id, 6)
    expect(theirs.result).toBe('claimed')
    await store.unclaim(record)
    expect((await store.state()).kind).toBe('owner') // not removed
    expect(readFileSync(join(dir, 'local-entry', 'owner.json'), 'utf8')).toBe(
      (theirs as { record: string }).record
    )
    await store.unclaim((theirs as { record: string }).record)
    expect((await store.state()).kind).toBe('none')
    // nothing there: no error
    await store.unclaim(record)
    // a second claimant loses and gets no record
    await store.claimRecord(id, 7)
    expect((await store.claimRecord({ ...id, userId: 'u-ben' }, 8)).result).toBe('exists')
  })
})

describe('the owner command: claim-allow', () => {
  it("copies the organisation of a recorded owner into this computer's settings and prints no id", async () => {
    const donor = seed('donor', {}, (p) => {
      mkdirSync(join(p, 'local-entry'), { recursive: true })
      writeFileSync(join(p, 'local-entry', 'owner.json'), OLD_RECORD)
    })
    const fresh = seed('fresh', {
      claimOrganizations: undefined,
      strictHosts: true,
      hosts: ['pc.ts.net:1']
    })
    const a = cmd('claim-allow', '--profile', fresh, '--from-profile', donor)
    expect(a.code).toBe(0)
    expect(a.out).toContain('now names 1 organisation')
    expect(a.out + a.err).not.toMatch(/o-1|u-amy|Amy/)
    const saved = JSON.parse(readFileSync(join(fresh, 'crm-entry.json'), 'utf8')) as Record<
      string,
      unknown
    >
    expect(saved.claimOrganizations).toEqual(['o-1'])
    expect(saved.strictHosts).toBe(true)
    expect(saved.hosts).toEqual(['pc.ts.net:1'])
    // twice: still one
    expect(cmd('claim-allow', '--profile', fresh, '--from-profile', donor).out).toContain(
      'now names 1 organisation'
    )
    expect(
      (
        JSON.parse(readFileSync(join(fresh, 'crm-entry.json'), 'utf8')) as {
          claimOrganizations: string[]
        }
      ).claimOrganizations
    ).toEqual(['o-1'])
    // a donor with no owner, a damaged list, no settings file: nothing changes
    const none = seed('none', {})
    expect(cmd('claim-allow', '--profile', fresh, '--from-profile', none).code).toBe(1)
    const bad = seed('bad', { claimOrganizations: ['', 3] })
    const before = readFileSync(join(bad, 'crm-entry.json'), 'utf8')
    expect(cmd('claim-allow', '--profile', bad, '--from-profile', donor).code).toBe(1)
    expect(readFileSync(join(bad, 'crm-entry.json'), 'utf8')).toBe(before)
    expect(
      cmd('claim-allow', '--profile', `${RUN}/no-such-folder`, '--from-profile', donor).code
    ).toBe(1)
    expect(cmd('status', '--profile', bad).out).toContain('damaged')
    // the computer can then be claimed by that organisation only
    const e = await reopen(fresh)
    expect(codeOf(await signIn(e, 'cat'))).toBe('not_set_up')
    expect((await signIn(e, 'amy')).status).toBe(200)
    await e.close()
  })
})

describe('fault 5: the local test itself refuses a Host that is not a loopback name', () => {
  it('isTrulyLocalRequest: tailnet and made-up names are not local, even from a loopback socket', async () => {
    const { isTrulyLocalRequest } = await import('./local-entry-update')
    const mk = (host: string) => ({
      socket: { localAddress: '127.0.0.1', remoteAddress: '127.0.0.1' },
      headers: { host, origin: `http://${host}` },
      rawHeaders: ['Host', host, 'Origin', `http://${host}`]
    })
    expect(isTrulyLocalRequest(mk('127.0.0.1:19671'))).toBe(true)
    expect(isTrulyLocalRequest(mk('localhost:19671'))).toBe(true)
    for (const host of [
      'pc.tail1.ts.net:19671',
      'evil.example',
      'localhost.evil.example:1',
      '127.0.0.1.evil.example:1',
      '10.0.0.5:1'
    ]) {
      expect(isTrulyLocalRequest(mk(host)), host).toBe(false)
    }
  })
})

// Helpers of the copied rig that this file does not need.
void [without, replace, add, note]
