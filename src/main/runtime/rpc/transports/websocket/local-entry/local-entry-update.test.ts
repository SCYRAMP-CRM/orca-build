import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import {
  createServer,
  request as httpRequest,
  type IncomingHttpHeaders,
  type Server
} from 'node:http'
import { connect, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createLocalEntry, type LocalEntry } from './local-entry'
import { resolveUpdateTarget, validatedServicePath } from './local-entry-update'

const COMMIT_A = 'a'.repeat(40)
const COMMIT_B = 'b'.repeat(40)
const LOGIN = 'owner@example.test'
const SERVICE_HOST = 'pc.tail1.ts.net:16787'

type Seen = { url: string; headers: IncomingHttpHeaders; body: string }

describe('update relay', () => {
  let dir: string
  let service: Server
  let servicePort: number
  let seen: Seen[]
  let reply: { status: number; type: string; body: string }
  let entryServer: Server
  let entry: LocalEntry
  let port: number

  const writeSwitch = (extra: Record<string, unknown> = {}): void =>
    writeFileSync(
      join(dir, 'crm-entry.json'),
      JSON.stringify({
        crmUrl: 'http://127.0.0.1:9',
        strictHosts: true,
        hosts: [SERVICE_HOST],
        update: { port: servicePort, host: SERVICE_HOST, login: LOGIN },
        ...extra
      })
    )

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'local-entry-update-'))
    seen = []
    reply = {
      status: 200,
      type: 'application/json',
      body: JSON.stringify({ current: COMMIT_A, latest: COMMIT_B, phase: 'idle' })
    }
    service = createServer((req, res) => {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', () => {
        seen.push({ url: req.url ?? '', headers: req.headers, body })
        res.writeHead(reply.status, { 'Content-Type': reply.type }).end(reply.body)
      })
    })
    await new Promise<void>((resolve) => service.listen(0, '127.0.0.1', resolve))
    servicePort = (service.address() as AddressInfo).port
    writeSwitch()
    entry = createLocalEntry({ profile: dir, runtime: () => null })
    entryServer = createServer(async (req, res) => {
      if (await entry.guard(req, res)) {
        return
      }
      if (await entry.handles(req)) {
        void entry.handle(req, res)
        return
      }
      res.writeHead(405).end()
    })
    await new Promise<void>((resolve) => entryServer.listen(0, '127.0.0.1', resolve))
    port = (entryServer.address() as AddressInfo).port
  })

  afterEach(() => {
    entryServer.close()
    service.close()
    rmSync(dir, { recursive: true, force: true })
  })

  function call(
    path: string,
    headers: Record<string, string | undefined> = {},
    body: string | undefined = '{}',
    method = 'POST'
  ) {
    return new Promise<{ status: number; text: string; json: Record<string, unknown> | null }>(
      (resolve, reject) => {
        const all: Record<string, string> = {
          Host: `localhost:${port}`,
          Origin: `http://localhost:${port}`,
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(body)),
          'Sec-Fetch-Site': 'same-origin'
        }
        for (const [name, value] of Object.entries(headers)) {
          if (value === undefined) {
            delete all[name]
          } else {
            all[name] = value
          }
        }
        const req = httpRequest({ host: '127.0.0.1', port, path, method, headers: all }, (res) => {
          let text = ''
          res.on('data', (chunk) => (text += chunk))
          res.on('end', () => {
            let json: Record<string, unknown> | null = null
            try {
              json = JSON.parse(text)
            } catch {
              // not JSON
            }
            resolve({ status: res.statusCode ?? 0, text, json })
          })
        })
        req.on('error', reject)
        req.end(method === 'GET' ? undefined : body)
      }
    )
  }

  const status = (extra: Record<string, string | undefined> = {}) =>
    call('/orca-update?action=status', extra)

  it('answers a local page with no sign-in at all, and says to the service what the service needs', async () => {
    const answer = await status()
    expect(answer.status).toBe(200)
    expect(answer.json).toEqual({ current: COMMIT_A, latest: COMMIT_B, phase: 'idle' })
    expect(seen).toHaveLength(1)
    expect(seen[0].url).toBe('/orca-update?action=status')
    expect(seen[0].body).toBe('{}')
    expect(seen[0].headers.host).toBe(SERVICE_HOST)
    expect(seen[0].headers.origin).toBe(`https://${SERVICE_HOST}`)
    expect(seen[0].headers['tailscale-user-login']).toBe(LOGIN)
    // The owner's login is never given back to the page.
    expect(answer.text).not.toContain(LOGIN)
  })

  it('works on localhost, 127.0.0.1 and with an origin written in capitals', async () => {
    for (const host of [`127.0.0.1:${port}`, `localhost:${port}`]) {
      const answer = await status({ Host: host, Origin: `http://${host}` })
      expect(answer.status).toBe(200)
    }
  })

  it('passes check and apply, apply only with a full commit name', async () => {
    expect((await call('/orca-update?action=check')).status).toBe(200)
    expect((await call(`/orca-update?action=apply&commit=${COMMIT_B}`)).status).toBe(200)
    expect(seen.map((row) => row.url)).toEqual([
      '/orca-update?action=check',
      `/orca-update?action=apply&commit=${COMMIT_B}`
    ])
    for (const bad of [
      '/orca-update?action=apply',
      '/orca-update?action=apply&commit=abc',
      `/orca-update?action=apply&commit=${COMMIT_B.toUpperCase()}`,
      `/orca-update?action=apply&commit=${COMMIT_B}&x=1`,
      '/orca-update?action=status&x=1',
      '/orca-update?action=rollback',
      '/orca-update',
      '/orca-update/extra?action=status',
      '/orca-update/?action=status'
    ]) {
      const answer = await call(bad)
      expect([400, 405], bad).toContain(answer.status)
    }
    expect(seen).toHaveLength(2)
  })

  it('refuses every request that is not made by a page of this very server', async () => {
    const refused: [string, Record<string, string | undefined>][] = [
      ['no origin (a program)', { Origin: undefined }],
      ['another local port', { Origin: 'http://localhost:3000' }],
      ['another site', { Origin: 'https://evil.example' }],
      ['null origin', { Origin: 'null' }],
      ['https origin on a plain host', { Origin: `https://localhost:${port}` }],
      ['cross-site fetch', { 'Sec-Fetch-Site': 'cross-site' }],
      ['same-site fetch from another port', { 'Sec-Fetch-Site': 'same-site' }],
      ['forwarded by a proxy', { 'X-Forwarded-For': '100.64.0.9' }],
      ['forwarded host', { 'X-Forwarded-Host': SERVICE_HOST }],
      ['forwarded header', { Forwarded: 'for=100.64.0.9' }],
      ['via a proxy', { Via: '1.1 proxy' }],
      ['real ip', { 'X-Real-Ip': '100.64.0.9' }],
      ['identity header sent by the client', { 'Tailscale-User-Login': LOGIN }],
      ['other tailscale header', { 'Tailscale-User-Name': 'Someone' }],
      ['funnel marker', { 'Tailscale-Funnel-Request': '?1' }]
    ]
    for (const [name, headers] of refused) {
      const answer = await status(headers)
      expect(answer.status, name).toBe(name.startsWith('no origin') ? 403 : 403)
    }
    expect(seen).toHaveLength(0)
  })

  it('does not answer at all on a name that is not this computer (rebinding, tailnet name)', async () => {
    for (const host of ['attacker.example:80', SERVICE_HOST, 'localhost.attacker.example']) {
      const answer = await status({ Host: host, Origin: `http://${host}` })
      // 421 (strict hosts) or the server's own old answer: never the update service.
      expect([405, 421], host).toContain(answer.status)
    }
    expect(seen).toHaveLength(0)
  })

  it('needs POST, a JSON content type and exactly {} as the body', async () => {
    expect((await call('/orca-update?action=status', {}, '{}', 'GET')).status).not.toBe(200)
    expect(
      (await call('/orca-update?action=status', { 'Content-Type': 'text/plain' })).status
    ).toBe(400)
    expect((await call('/orca-update?action=status', {}, '{"a":1}')).status).toBe(400)
    expect((await call('/orca-update?action=status', {}, '[]')).status).toBe(400)
    expect((await call('/orca-update?action=status', {}, '')).status).toBe(400)
    expect(seen).toHaveLength(0)
  })

  it('passes on only the fields a page shows, and none that are not commits', async () => {
    reply.body = JSON.stringify({
      current: COMMIT_A,
      latest: null,
      phase: 'failed',
      message: 'Could not verify a release from GitHub.',
      owner: 'someone',
      email: LOGIN
    })
    const answer = await status()
    expect(answer.json).toEqual({
      current: COMMIT_A,
      latest: null,
      phase: 'failed',
      message: 'Could not verify a release from GitHub.'
    })
    reply.body = JSON.stringify({ current: '<script>', latest: null, phase: 'idle' })
    expect((await status()).status).toBe(502)
    reply.body = JSON.stringify({ current: null, latest: null, phase: 'dancing' })
    expect((await status()).status).toBe(502)
    reply.body = 'not json'
    expect((await status()).status).toBe(502)
    reply.type = 'text/plain'
    reply.body = JSON.stringify({ current: null, latest: null, phase: 'idle' })
    expect((await status()).status).toBe(502)
  })

  it('maps the service answers: 409 means check first, anything else is unavailable', async () => {
    reply = { status: 409, type: 'text/plain', body: 'Check for updates to refresh' }
    const answer = await call(`/orca-update?action=apply&commit=${COMMIT_B}`)
    expect(answer.status).toBe(409)
    expect(answer.json).toEqual({ code: 'check_first' })
    for (const code of [401, 403, 404, 500]) {
      reply = { status: code, type: 'text/plain', body: 'Build updates unavailable' }
      const refused = await status()
      expect(refused.status).toBe(502)
      expect(refused.text).not.toContain('Build updates') // the service's own words are not passed on
    }
    reply.status = 200
    service.close()
    expect((await status()).status).toBe(502)
  })

  it('does not answer when no service is set up, or the settings switch it off', async () => {
    writeSwitch({ update: false })
    expect((await status()).status).toBe(404)
    writeSwitch({ update: { port: servicePort, host: 'not a host', login: LOGIN } })
    expect((await status()).status).toBe(404)
    writeSwitch({ update: { port: servicePort, host: SERVICE_HOST, login: 'no-at-sign' } })
    expect((await status()).status).toBe(404)
    // This server's own port is never the service (a loop).
    writeSwitch({ update: { port, host: SERVICE_HOST, login: LOGIN } })
    expect((await status()).status).toBe(404)
    expect(seen).toHaveLength(0)
  })

  it('is not there without the entry switch: nothing changes for a server that never turned it on', async () => {
    rmSync(join(dir, 'crm-entry.json'))
    expect(
      await entry.handles({
        url: '/orca-update?action=status',
        method: 'POST',
        headers: { host: `localhost:${port}` }
      } as never)
    ).toBe(false)
    expect((await status()).status).toBe(405)
    expect(seen).toHaveLength(0)
  })

  it('refuses a second Host or Origin header and a request with a foreign socket address', async () => {
    const duplicate = await new Promise<string>((resolve) => {
      const socket = connect(port, '127.0.0.1')
      let text = ''
      socket.on('data', (chunk) => (text += chunk))
      socket.on('close', () => resolve(text))
      socket.write(
        `POST /orca-update?action=status HTTP/1.1\r\nHost: localhost:${port}\r\nHost: localhost:${port}\r\nOrigin: http://localhost:${port}\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}`
      )
    })
    expect(duplicate).not.toContain('200 OK')
    const doubleOrigin = await new Promise<string>((resolve) => {
      const socket = connect(port, '127.0.0.1')
      let text = ''
      socket.on('data', (chunk) => (text += chunk))
      socket.on('close', () => resolve(text))
      socket.write(
        `POST /orca-update?action=status HTTP/1.1\r\nHost: localhost:${port}\r\nOrigin: http://localhost:${port}\r\nOrigin: http://localhost:${port}\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}`
      )
    })
    expect(doubleOrigin).not.toContain('200 OK')
    expect(seen).toHaveLength(0)
  })

  it('reads the service from the owner’s own start files when the entry file has no update part', async () => {
    const app = mkdtempSync(join(tmpdir(), 'local-entry-app-'))
    try {
      const profile = join(app, 'data')
      mkdirSync(profile, { recursive: true })
      mkdirSync(join(app, 'app', 'support', 'release'), { recursive: true })
      mkdirSync(join(app, 'app', 'support', 'bootstrap'), { recursive: true })
      writeFileSync(
        join(app, 'app', 'support', 'release', 'browser-update.config.json'),
        JSON.stringify({ port: 16793, ownerLogin: LOGIN })
      )
      writeFileSync(
        join(app, 'app', 'support', 'bootstrap', 'config-build.json'),
        JSON.stringify({ allowedHost: SERVICE_HOST })
      )
      expect(await resolveUpdateTarget(profile, undefined)).toEqual({
        port: 16793,
        host: SERVICE_HOST,
        login: LOGIN
      })
      // The entry file's own part wins; `false` switches off.
      expect(
        (await resolveUpdateTarget(profile, { port: 20000, host: SERVICE_HOST, login: 'x@y' }))
          ?.port
      ).toBe(20000)
      expect(await resolveUpdateTarget(profile, false)).toBeNull()
      expect(await resolveUpdateTarget(join(app, 'a', 'b'), undefined)).toBeNull()
    } finally {
      rmSync(app, { recursive: true, force: true })
    }
  })

  it('does not ask the server to listen on [::1] unless the entry file says so (the Build launcher stops a server that does)', async () => {
    expect(await entry.holdsIpv6()).toBe(false)
    writeSwitch({ holdIpv6: true })
    expect(await entry.holdsIpv6()).toBe(true)
    writeSwitch({ holdIpv6: 'yes' })
    expect(await entry.holdsIpv6()).toBe(false)
  })

  it('has a short list of paths it will ask the service', () => {
    expect(validatedServicePath('/orca-update?action=status')).toBe('/orca-update?action=status')
    expect(validatedServicePath('/orca-update?action=status&action=check')).toBeNull()
    expect(validatedServicePath('/other?action=status')).toBeNull()
  })

  it('keeps at most a few requests at the service at once', async () => {
    const slow = createServer((_req, res) =>
      setTimeout(
        () =>
          res
            .writeHead(200, { 'Content-Type': 'application/json' })
            .end(JSON.stringify({ current: null, latest: null, phase: 'idle' })),
        400
      )
    )
    await new Promise<void>((resolve) => slow.listen(0, '127.0.0.1', resolve))
    writeSwitch({
      update: { port: (slow.address() as AddressInfo).port, host: SERVICE_HOST, login: LOGIN }
    })
    try {
      const results = await Promise.all(Array.from({ length: 8 }, () => status()))
      const codes = results.map((row) => row.status).sort()
      expect(codes.filter((code) => code === 200).length).toBe(4)
      expect(codes.filter((code) => code === 429).length).toBe(4)
    } finally {
      slow.close()
    }
  })
})
