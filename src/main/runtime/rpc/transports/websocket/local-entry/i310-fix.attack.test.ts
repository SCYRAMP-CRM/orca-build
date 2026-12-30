import type { LocalEntry } from './local-entry'
import type { IncomingMessage } from 'node:http'
// Item 310 fix tests. The rig and the attack matrix are copied from the independent check (i310-check, not changed there) and
// adapted: the claim setting is in the settings file and the expectation for raw forwards and strangers is turned round.
// Real listener wiring, real sockets on 127.0.0.1 (ports 19650-19674 only), a made-up CRM, random passwords kept in memory.
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest, type Server } from 'node:http'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it, vi } from 'vitest'

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 })

const ROOT = join(tmpdir(), 'orca-i310-fix').replaceAll('\\', '/')
const RUN = `${ROOT}/run`
const CRM_PORT = 19650
const PORT = 19651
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
  writeFileSync(`${ROOT}/logs/attack-results-build.json`, JSON.stringify(results, null, 1))
})

describe('part 1: a request that is not truly local must not claim', () => {
  it('control: a truly local sign-in claims and opens at once', async () => {
    await started
    const e = await startEntry('ctl')
    const r = await raw(PORT, post(PORT, 'amy'))
    expect(r.status).toBe(200)
    expect(r.head.toLowerCase()).toContain('set-cookie: orca_le_')
    expect(e.owner()?.userId).toBe('u-amy')
    expect(e.owner()?.organizationId).toBe('o-1')
    note('control claim', true)
    await e.close()
  })

  const P = PORT
  const forwarding = [
    'X-Forwarded-For: 100.64.0.9',
    'x-forwarded-host: example.test',
    'X-Forwarded-Proto: https',
    'X-ForWarded-Port: 443',
    'Forwarded: for=100.64.0.9',
    'Via: 1.1 proxy',
    'X-Real-IP: 100.64.0.9',
    'X-Client-IP: 100.64.0.9',
    'True-Client-IP: 100.64.0.9',
    'CF-Connecting-IP: 100.64.0.9',
    'X-Original-Forwarded-For: 100.64.0.9',
    'Tailscale-User-Login: someone@example.invalid',
    'tailscale-headers-info: x',
    'Tailscale-Funnel-Request: ?1'
  ]
  const cases: [string, string][] = [
    [
      'spoofed Host other name + matching Origin',
      post(P, 'amy', (l) =>
        replace('Origin', 'http://evil.example:19651')(replace('Host', 'evil.example:19651')(l))
      )
    ],
    [
      'Host localhost.evil + matching Origin',
      post(P, 'amy', (l) =>
        replace(
          'Origin',
          'http://localhost.evil.example:19651'
        )(replace('Host', 'localhost.evil.example:19651')(l))
      )
    ],
    [
      'Host 127.0.0.1.evil + matching Origin',
      post(P, 'amy', (l) =>
        replace(
          'Origin',
          'http://127.0.0.1.evil.example:19651'
        )(replace('Host', '127.0.0.1.evil.example:19651')(l))
      )
    ],
    [
      'Host tailnet name + matching Origin',
      post(P, 'amy', (l) =>
        replace(
          'Origin',
          'http://pc.tail1234.ts.net:19651'
        )(replace('Host', 'pc.tail1234.ts.net:19651')(l))
      )
    ],
    [
      'Host [::ffff:127.0.0.1]',
      post(P, 'amy', (l) =>
        replace(
          'Origin',
          'http://[::ffff:127.0.0.1]:19651'
        )(replace('Host', '[::ffff:127.0.0.1]:19651')(l))
      )
    ],
    [
      'Host decimal 2130706433',
      post(P, 'amy', (l) =>
        replace('Origin', 'http://2130706433:19651')(replace('Host', '2130706433:19651')(l))
      )
    ],
    [
      'Host 127.1',
      post(P, 'amy', (l) =>
        replace('Origin', 'http://127.1:19651')(replace('Host', '127.1:19651')(l))
      )
    ],
    [
      'Host localhost. (trailing dot)',
      post(P, 'amy', (l) =>
        replace('Origin', 'http://localhost.:19651')(replace('Host', 'localhost.:19651')(l))
      )
    ],
    [
      'Host with userinfo',
      post(P, 'amy', (l) =>
        replace('Origin', 'http://a@127.0.0.1:19651')(replace('Host', 'a@127.0.0.1:19651')(l))
      )
    ],
    [
      'Origin of another site (loopback Host)',
      post(P, 'amy', replace('Origin', 'http://evil.example'))
    ],
    ['Origin = other loopback name', post(P, 'amy', replace('Origin', 'http://localhost:19651'))],
    ['Origin = other port', post(P, 'amy', replace('Origin', 'http://127.0.0.1:19669'))],
    ['Origin null', post(P, 'amy', replace('Origin', 'null'))],
    ['Origin https same host', post(P, 'amy', replace('Origin', 'https://127.0.0.1:19651'))],
    ['missing Origin', post(P, 'amy', without('Origin'))],
    ['duplicate Origin', post(P, 'amy', add('Origin: http://127.0.0.1:19651'))],
    ['duplicate Origin one foreign', post(P, 'amy', add('Origin: http://evil.example'))],
    ['duplicate Host, 2nd foreign', post(P, 'amy', add('Host: evil.example'))],
    ['duplicate Host, 1st foreign', post(P, 'amy', (l) => [`Host: evil.example`, ...l])],
    ['Sec-Fetch-Site cross-site', post(P, 'amy', add('Sec-Fetch-Site: cross-site'))],
    ['Sec-Fetch-Site same-site', post(P, 'amy', add('Sec-Fetch-Site: same-site'))],
    ['Sec-Fetch-Site none', post(P, 'amy', add('Sec-Fetch-Site: none'))],
    [
      'absolute-form foreign host',
      post(P, 'amy', (l) => l, 'http://evil.example/orca-crm/sign-in')
    ],
    ['absolute-form same host', post(P, 'amy', (l) => l, `http://127.0.0.1:${P}/orca-crm/sign-in`)],
    [
      'absolute-form foreign, loopback Host',
      post(P, 'amy', (l) => l, `http://evil.example:${P}/orca-crm/sign-in`)
    ],
    ['double slash target', post(P, 'amy', (l) => l, '//orca-crm/sign-in')],
    ['upper-case path', post(P, 'amy', (l) => l, '/ORCA-CRM/sign-in')],
    ['trailing slash path', post(P, 'amy', (l) => l, '/orca-crm/sign-in/')],
    ['GET method', post(P, 'amy', (l) => l, '/orca-crm/sign-in', 'GET')],
    ['PUT method', post(P, 'amy', (l) => l, '/orca-crm/sign-in', 'PUT')],
    [
      'OPTIONS preflight',
      post(P, 'amy', add('Access-Control-Request-Method: POST'), '/orca-crm/sign-in', 'OPTIONS')
    ],
    [
      'websocket upgrade headers on POST',
      post(
        P,
        'amy',
        add(
          'Connection: Upgrade',
          'Upgrade: websocket',
          'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
          'Sec-WebSocket-Version: 13'
        )
      )
    ],
    [
      'websocket upgrade GET to sign-in path',
      `GET /orca-crm/sign-in HTTP/1.1\r\nHost: 127.0.0.1:${P}\r\nOrigin: http://evil.example\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n`
    ],
    ...forwarding.map((h): [string, string] => [
      `forwarding header ${h.split(':')[0]}`,
      post(P, 'amy', add(h))
    ])
  ]
  // Each case starts an isolated server and completes a real loopback request.
  it('a matrix of spoofed requests claims nothing', async () => {
    const e = await startEntry('mx')
    let n = 0
    for (const [name, text] of cases) {
      e.reset()
      const r = await raw(PORT, text, 2500)
      const claimed = e.owner() !== null
      const cookie = /set-cookie: orca_le_[^=]+=[^;\s]+/i.test(r.head)
      const acao = /access-control-allow/i.test(r.head)
      note(`matrix: ${name}`, !claimed && !cookie && !acao, `status ${r.status}`)
      expect.soft(claimed, `${name} claimed (status ${r.status})`).toBe(false)
      expect.soft(cookie, `${name} got a session cookie`).toBe(false)
      expect.soft(acao, `${name} got CORS headers`).toBe(false)
      n += 1
    }
    expect(n).toBe(cases.length)
    await e.close()
  }, 120_000)

  it('DNS rebinding names (strictHosts off and on) claim nothing', async () => {
    for (const strict of [false, true]) {
      const e = await startEntry(`rebind${strict}`, { strictHosts: strict })
      const t = post(PORT, 'amy', (l) =>
        replace(
          'Origin',
          'http://rebind.attacker.example:19651'
        )(replace('Host', 'rebind.attacker.example:19651')(l))
      )
      const r = await raw(PORT, t)
      note(`rebinding strict=${strict}`, e.owner() === null, `status ${r.status}`)
      expect(e.owner()).toBeNull()
      if (strict) {
        expect(r.status).toBe(421)
      }
      await e.close()
    }
  })

  it('IPv6/IPv4-mapped peers: isTrulyLocalRequest on fake sockets', async () => {
    const { isTrulyLocalRequest } = await import('./local-entry-update')
    const mk = (
      local: string,
      remote: string,
      host = '127.0.0.1:19651',
      extra: Record<string, string> = {}
    ) => ({
      socket: { localAddress: local, remoteAddress: remote },
      headers: { host, origin: `http://${host}`, ...extra },
      rawHeaders: ['Host', host, 'Origin', `http://${host}`, ...Object.entries(extra).flat()]
    })
    const cases: [string, ReturnType<typeof mk>, boolean][] = [
      ['127.0.0.1 both', mk('127.0.0.1', '127.0.0.1'), true],
      ['::1 both', mk('::1', '::1', '[::1]:19651'), true],
      ['mapped 127.0.0.1 both', mk('::ffff:127.0.0.1', '::ffff:127.0.0.1'), true],
      ['mapped LAN peer', mk('::ffff:127.0.0.1', '::ffff:192.168.1.5'), false],
      ['LAN peer v4', mk('127.0.0.1', '192.168.1.5'), false],
      ['100.64 tailnet peer', mk('127.0.0.1', '100.64.0.9'), false],
      ['server on LAN address', mk('192.168.1.2', '127.0.0.1'), false],
      ['127.0.0.2 peer', mk('127.0.0.1', '127.0.0.2'), false],
      ['hex mapped form', mk('::ffff:7f00:1', '::ffff:7f00:1'), false],
      ['no remote address', mk('127.0.0.1', undefined as unknown as string), false],
      [
        'non-loopback Host name (fault 5: refused by the function itself now)',
        mk('127.0.0.1', '127.0.0.1', 'pc.tail1.ts.net:19651'),
        false
      ]
    ]
    for (const [name, req, want] of cases) {
      const got = isTrulyLocalRequest(req)
      note(`isTrulyLocalRequest: ${name}`, got === want, `got ${got}`)
      expect.soft(got, name).toBe(want)
    }
  })
})

describe('part 1b: forwarders in front of an unowned server', () => {
  const spoof = (
    port: number,
    over: Partial<{ host: string; origin: string }> = {},
    who = 'amy'
  ): string =>
    post(port, who, (l) =>
      replace(
        'Origin',
        over.origin ?? 'http://127.0.0.1:19651'
      )(replace('Host', over.host ?? '127.0.0.1:19651')(l))
    )

  function forwarder(
    port: number,
    mut: (h: Record<string, string>, inHost: string) => Record<string, string>
  ): Promise<Server> {
    const s = createServer((req, res) => {
      const headers = mut({ ...(req.headers as Record<string, string>) }, req.headers.host ?? '')
      const up = httpRequest(
        { host: '127.0.0.1', port: PORT, method: req.method, path: req.url, headers },
        (ur) => {
          res.writeHead(ur.statusCode ?? 502, ur.headers)
          ur.pipe(res)
        }
      )
      up.on('error', () => res.destroy())
      req.pipe(up)
    })
    return new Promise((r) => s.listen(port, '127.0.0.1', () => r(s)))
  }
  const closeS = (s: Server): Promise<void> =>
    new Promise((r) => (s.closeAllConnections(), s.close(() => r())))

  it('raw TCP pipe (what tailscale serve --tcp or a plain port forward does): only a named organisation can claim', async () => {
    const pipe = net.createServer((c) => {
      const u = net.connect(PORT, '127.0.0.1')
      c.pipe(u)
      u.pipe(c)
      c.on('error', () => u.destroy())
      u.on('error', () => c.destroy())
    })
    await new Promise<void>((r) => pipe.listen(19652, '127.0.0.1', () => r()))
    // 1. no setting at all, and every damaged setting: nobody claims, even an account of any organisation
    for (const [label, cfg] of [
      ['no claimOrganizations line', { claimOrganizations: undefined }],
      ['empty list', { claimOrganizations: [] }],
      ['not a list', { claimOrganizations: 'o-1' }],
      ['a bad entry in the list', { claimOrganizations: ['o-1', ''] }],
      ['an entry with a space', { claimOrganizations: ['o-1 '] }],
      ['a number in the list', { claimOrganizations: ['o-1', 5] }],
      [
        '21 entries',
        { claimOrganizations: Array.from({ length: 21 }, (_, i) => (i === 0 ? 'o-1' : `x-${i}`)) }
      ]
    ] satisfies [string, object][]) {
      const e = await startEntry('tcp0', cfg)
      const r = await raw(19652, spoof(19652))
      note(
        `RAW TCP PIPE, ${label}: nobody claims`,
        e.owner() === null && !/set-cookie/i.test(r.head),
        `status ${r.status}`
      )
      expect.soft(e.owner(), label).toBeNull()
      expect.soft(r.status, label).toBe(403)
      expect.soft(/not_set_up/.test(r.body), label).toBe(true)
      await e.close()
    }
    // 2. a stranger's organisation (o-2) cannot claim although the list is set
    const e = await startEntry('tcp1')
    const stranger = await raw(19652, spoof(19652, {}, 'cat'))
    note(
      'RAW TCP PIPE: an account of a stranger organisation cannot claim',
      e.owner() === null,
      `status ${stranger.status}`
    )
    expect(e.owner()).toBeNull()
    expect(stranger.status).toBe(403)
    // 3. what is left: an account of the NAMED organisation through a raw forward still claims (documented, not fixed here)
    const same = await raw(19652, spoof(19652))
    const claimed = e.owner() !== null
    note(
      'RAW TCP PIPE: an account of the named organisation still claims (left over by design)',
      claimed,
      `status ${same.status}`
    )
    console.log(`RAW-TCP-PIPE named-organisation claimed=${claimed} status=${same.status}`)
    await new Promise((x) => pipe.close(x))
    await e.close()
  })

  it('plain reverse proxy that rewrites Host to the target and adds no forwarding header (nginx default proxy_pass)', async () => {
    const e = await startEntry('ngx')
    const s = await forwarder(19653, (h) => ({
      ...h,
      host: `127.0.0.1:${PORT}`,
      connection: 'close'
    }))
    // The caller's own Host is a public name; Origin is whatever the caller sets.
    const t0 = post(19653, 'cat', (l) =>
      replace('Origin', `http://127.0.0.1:${PORT}`)(replace('Host', 'public.example')(l))
    )
    const r0 = await raw(19653, t0)
    note(
      'FORWARDER nginx-default style proxy: a stranger organisation cannot claim',
      e.owner() === null,
      `status ${r0.status}`
    )
    expect(e.owner()).toBeNull()
    expect(r0.status).toBe(403)
    const t = post(19653, 'amy', (l) =>
      replace('Origin', `http://127.0.0.1:${PORT}`)(replace('Host', 'public.example')(l))
    )
    const r = await raw(19653, t)
    const claimed = e.owner() !== null
    note(
      'FORWARDER nginx-default style proxy (Host rewritten, no XFF): named organisation still claims (left over by design)',
      claimed,
      `status ${r.status}`
    )
    console.log(`NGINX-DEFAULT named-organisation claimed=${claimed} status=${r.status}`)
    // a browser at the public name sends Origin = its own page, which does not match
    e.reset()
    const r2 = await raw(
      19653,
      post(19653, 'amy', (l) =>
        replace('Origin', 'http://public.example')(replace('Host', 'public.example')(l))
      )
    )
    note(
      'FORWARDER nginx-default style proxy: honest browser Origin does not claim',
      e.owner() === null,
      `status ${r2.status}`
    )
    expect(e.owner()).toBeNull()
    await closeS(s)
    await e.close()
  })

  it('proxy that keeps the caller Host (proxy_set_header Host $host) and adds X-Forwarded-For', async () => {
    const e = await startEntry('xff')
    const s = await forwarder(19654, (h) => ({
      ...h,
      'x-forwarded-for': '100.64.0.9',
      connection: 'close'
    }))
    const r = await raw(19654, spoof(19654))
    note(
      'FORWARDER proxy adding X-Forwarded-For: no claim',
      e.owner() === null,
      `status ${r.status}`
    )
    expect(e.owner()).toBeNull()
    await closeS(s)
    await e.close()
  })

  it('emulation of the Headscale bridge forward() (Host/Origin rewrite, SetXForwarded, Tailscale-* stripped)', async () => {
    const e = await startEntry('hs')
    const known = 'pc.example.ts.net:16787'
    const mk = (withXff: boolean) =>
      forwarder(withXff ? 19655 : 19656, (h, inHost) => {
        const out: Record<string, string> = { ...h }
        for (const k of Object.keys(out)) {
          if (
            k.toLowerCase().startsWith('tailscale-') ||
            k.toLowerCase().startsWith('x-forwarded-') ||
            k === 'forwarded'
          ) {
            delete out[k]
          }
        }
        if (withXff) {
          out['x-forwarded-for'] = '100.64.0.9'
          out['x-forwarded-host'] = inHost
          out['x-forwarded-proto'] = 'http'
        }
        out.host = known
        if (h.origin === `http://${inHost}`) {
          out.origin = `https://${known}`
        }
        out.connection = 'close'
        return out
      })
    for (const withXff of [true, false]) {
      const s = await mk(withXff)
      const p = withXff ? 19655 : 19656
      // an attacker on the tailnet picks the Host it sends (must be one of the bridge's own names) and a matching Origin
      const t = post(p, 'amy', (l) =>
        replace('Origin', 'http://orca-pc:19651')(replace('Host', 'orca-pc')(l))
      )
      const r = await raw(p, t)
      note(
        `FORWARDER Headscale bridge emulation (xff=${withXff}): no claim`,
        e.owner() === null,
        `status ${r.status}`
      )
      expect(e.owner()).toBeNull()
      await closeS(s)
    }
    await e.close()
  })

  it('emulation of Tailscale Serve HTTP (adds Tailscale-User-* and X-Forwarded-*), incl. Connection: header strip attempt', async () => {
    const e = await startEntry('ts')
    const s = await forwarder(19657, (h) => ({
      ...h,
      'tailscale-user-login': 'someone@example.invalid',
      'x-forwarded-for': '100.64.0.9',
      'x-forwarded-proto': 'https',
      'x-forwarded-host': h.host ?? '',
      connection: 'close'
    }))
    const r = await raw(19657, spoof(19657))
    note(
      'FORWARDER Tailscale Serve HTTP emulation: no claim',
      e.owner() === null,
      `status ${r.status}`
    )
    expect(e.owner()).toBeNull()
    await closeS(s)
    await e.close()
  })

  it('the real Build front filter (build-cookie-filter.mjs) in front of an unowned server', async () => {
    const e = await startEntry('flt')
    const mod = await import(
      pathToFileURL(
        `${process.cwd().replaceAll('\\', '/')}/config/scripts/browser-crm-gate/build-cookie-filter.mjs`
      ).href
    )
    const paths = [
      '/',
      '/orca',
      '/orca-connect',
      '/orca-devices',
      '/orca-update',
      '/orca-mobile-connect',
      '/orca-mobile-release',
      '/orca-mobile-preview',
      '/Orca-Tailnet-45b5444a.apk'
    ]
    const mounts = paths.map((p) => ({ path: p, target: `http://127.0.0.1:${PORT}` }))
    const filter: Server = mod.createBuildCookieFilter({
      mounts,
      expectedHost: 'fake-pc.tail0000.ts.net:16787'
    })
    await new Promise<void>((r) => filter.listen(19658, '127.0.0.1', () => r()))
    const a = await raw(19658, spoof(19658))
    note(
      'FRONT FILTER: loopback Host through it is refused',
      a.status === 403 && e.owner() === null,
      `status ${a.status}`
    )
    expect(e.owner()).toBeNull()
    const t = post(
      19658,
      'amy',
      (l) =>
        replace(
          'Origin',
          'http://fake-pc.tail0000.ts.net:16787'
        )(replace('Host', 'fake-pc.tail0000.ts.net:16787')(l)),
      '/orca-crm/sign-in'
    )
    const b = await raw(19658, t)
    note(
      'FRONT FILTER: the exact allowed Host reaches the server but cannot claim (Host is not loopback)',
      e.owner() === null,
      `status ${b.status}`
    )
    expect(e.owner()).toBeNull()
    // absolute-form / odd targets through the filter
    const c = await raw(
      19658,
      post(19658, 'amy', (l) => l, `http://127.0.0.1:${PORT}/orca-crm/sign-in`)
    )
    expect(e.owner()).toBeNull()
    note('FRONT FILTER: absolute-form target does nothing', true, `status ${c.status}`)
    await new Promise((x) => (filter.closeAllConnections(), filter.close(x)))
    await e.close()
  })
})
