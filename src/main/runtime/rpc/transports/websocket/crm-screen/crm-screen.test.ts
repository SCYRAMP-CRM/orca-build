import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http, { type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { screenPlaceOf } from '../local-entry/local-entry-hosts'
import { createCrmScreen, type CrmScreen } from './crm-screen'
import { APP_NAME } from '../../../../../../shared/app-brand/app-brand'

const PACKAGE_ID = 'abcdef0123456789abcdef01'
const TOKEN = 'crm-token-value-0123456789'
const BIND = 'page-secret'
const LISTED = 'orca-a.example.ts.net:16787'
const POLICY = { hosts: [LISTED], strictHosts: true }
const ID = '00000000-0000-4000-8000-0000000196c1'

// A stand-in for the packaged CRM pages: answers a page, and one path that stops the helper.
const FAKE_SERVER = `
const http = require('node:http')
require('node:fs').writeFileSync(process.env.PID_FILE || require('node:os').tmpdir() + '/crm-screen-fake.pid', String(process.pid))
http.createServer((req, res) => {
  if (req.url.startsWith('/sam-crm/crash')) process.exit(3)
  res.writeHead(200, { 'content-type': 'text/html' })
  res.end('<!doctype html><html><head><title>t</title></head><body>screen ' + req.url + '</body></html>')
}).listen(0, '127.0.0.1', () => console.log('Ready in 1ms'))
`

type Seen = { path: string; cookie: string | undefined; method: string; csrf: string | undefined }
let crm: Server
const seen: Seen[] = []
let crmOrigin = ''

function startCrm(): Promise<void> {
  crm = http.createServer((req, res) => {
    seen.push({
      path: req.url ?? '',
      cookie: req.headers.cookie,
      method: req.method ?? '',
      csrf: req.headers['x-csrf-token'] as string | undefined
    })
    if (req.url === '/v1/auth/csrf-token') {
      const token = 'a'.repeat(64)
      res.writeHead(200, {
        'content-type': 'application/json',
        'set-cookie': `crm_csrf=${token}; Path=/`
      })
      res.end(JSON.stringify({ csrfToken: token }))
      return
    }
    if (
      req.url?.startsWith('/v1/org/claude-pool/') ||
      req.url?.startsWith('/v1/org/claude-subscriptions')
    ) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ pool: true }))
      return
    }
    if (req.url?.startsWith('/v1/org/projects')) {
      res.writeHead(req.method === 'POST' ? 201 : 200, {
        'content-type': 'application/json',
        'set-cookie': 'crm_token=leak; Path=/'
      })
      res.end(JSON.stringify({ projects: [{ id: 'p1', name: 'Made-up project' }] }))
      return
    }
    res.writeHead(403, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: 'Forbidden by the CRM' }))
  })
  return new Promise((resolve) => crm.listen(0, '127.0.0.1', resolve))
}

describe('CRM screens in Build', () => {
  let root: string
  let profile: string
  let runtimeDir: string
  let server: Server
  let base = ''
  let screen: CrmScreen
  let alive = true
  let signedInCookie = 'orca_le_x=yes'
  const endCrmSession = vi.fn(async () => {
    alive = false
  })

  const entry = {
    enabled: async () => true,
    // The entry's own rule for where a request is made (loopback, or exactly a listed name).
    crmOrigin: async (request: IncomingMessage) =>
      screenPlaceOf(request.headers.host, POLICY)?.origin ?? null,
    crmSession: async (request: IncomingMessage) =>
      request.headers.cookie?.includes(signedInCookie) &&
      screenPlaceOf(request.headers.host, POLICY) !== null
        ? {
            hash: 'h1',
            token: TOKEN,
            crmUrl: crmOrigin,
            userId: 'u1',
            organizationId: 'org1',
            displayName: 'Test Owner',
            bound: request.headers['x-orca-entry-bind'] === BIND
          }
        : null,
    crmSessionAlive: async () => alive,
    endCrmSession
  }

  function listen(): Promise<void> {
    screen = createCrmScreen({ profile, entry: () => entry, idleStopMs: 600, idleCheckMs: 200 })
    server = http.createServer(async (request, response) => {
      if (await screen.handles(request)) {
        void screen.handle(request, response)
      } else {
        response.writeHead(404).end('not the screen')
      }
    })
    return new Promise((resolve) =>
      server.listen(0, '127.0.0.1', () => {
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
        resolve()
      })
    )
  }

  const signedIn = { cookie: 'orca_le_x=yes' }
  const bound = { cookie: 'orca_le_x=yes', 'x-orca-entry-bind': BIND }

  function install(): void {
    const dir = join(runtimeDir, PACKAGE_ID)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'server.js'), FAKE_SERVER)
  }

  function writeSwitch(value: unknown): void {
    writeFileSync(join(profile, 'crm-screens.json'), JSON.stringify(value))
  }

  beforeAll(async () => {
    await startCrm()
    crmOrigin = `http://127.0.0.1:${(crm.address() as AddressInfo).port}`
  })
  afterAll(() => new Promise((resolve) => crm.close(resolve)))

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'crm-screen-test-'))
    profile = join(root, 'profile')
    runtimeDir = join(root, 'packages')
    mkdirSync(profile, { recursive: true })
    mkdirSync(runtimeDir, { recursive: true })
    alive = true
    signedInCookie = 'orca_le_x=yes'
    endCrmSession.mockClear()
    seen.length = 0
    await listen()
  })

  afterEach(async () => {
    await screen.close()
    await new Promise((resolve) => server.close(resolve))
    rmSync(root, { recursive: true, force: true })
  })

  it('does not answer at all without the switch file', async () => {
    const response = await fetch(`${base}/sam-crm/dashboard`, { headers: signedIn })
    expect(response.status).toBe(404)
    expect(await response.text()).toBe('not the screen')
  })

  it('turns a missing package into a plain page, with Orca unaffected', async () => {
    writeSwitch({ runtimeDir, packageId: PACKAGE_ID })
    const page = await fetch(`${base}/sam-crm/dashboard`, {
      headers: { ...signedIn, 'sec-fetch-dest': 'iframe' }
    })
    expect(page.status).toBe(503)
    expect(page.headers.get('x-frame-options')).toBe('SAMEORIGIN')
    expect(await page.text()).toContain('not installed on this computer')
    const api = await fetch(`${base}/sam-crm/api/v1/org/projects`, { headers: bound })
    expect(api.status).toBe(503)
    expect(((await api.json()) as { error: string }).error).toContain('not installed')
    const status = await fetch(`${base}/sam-crm/__status`, { headers: signedIn })
    expect(await status.json()).toMatchObject({ ready: false })
  })

  it('says so when the settings are wrong', async () => {
    writeSwitch({ runtimeDir: 'relative', packageId: 'nope' })
    const page = await fetch(`${base}/sam-crm/dashboard`, {
      headers: { ...signedIn, 'sec-fetch-dest': 'iframe' }
    })
    expect(page.status).toBe(503)
    expect(await page.text()).toContain('not set up correctly')
  })

  describe('with the package installed', () => {
    beforeEach(() => {
      install()
      writeSwitch({ runtimeDir, packageId: PACKAGE_ID })
    })

    it('gives nothing without a sign-in', async () => {
      const api = await fetch(`${base}/sam-crm/api/v1/org/projects`, {
        headers: { 'x-orca-entry-bind': BIND }
      })
      expect(api.status).toBe(401)
      const page = await fetch(`${base}/sam-crm/dashboard`, {
        headers: { 'sec-fetch-dest': 'iframe' }
      })
      expect(page.status).toBe(401)
      expect(await page.text()).toContain('Sign in')
      const navigation = await fetch(`${base}/sam-crm/dashboard`, {
        headers: { 'sec-fetch-dest': 'document' },
        redirect: 'manual'
      })
      expect(navigation.status).toBe(303)
      expect(navigation.headers.get('location')).toContain('page=crm')
      expect(seen).toHaveLength(0)
    })

    it('gives the calls nothing to a copied cookie without the second value', async () => {
      const api = await fetch(`${base}/sam-crm/api/v1/org/projects`, { headers: signedIn })
      expect(api.status).toBe(401)
      expect(api.headers.get('x-orca-bind')).toBe('required')
      const wrong = await fetch(`${base}/sam-crm/api/v1/org/projects`, {
        headers: { ...signedIn, 'x-orca-entry-bind': 'not-the-secret' }
      })
      expect(wrong.status).toBe(401)
      expect(seen).toHaveLength(0)
    })

    it('refuses a page of another local port and another site', async () => {
      for (const site of ['same-site', 'cross-site']) {
        const api = await fetch(`${base}/sam-crm/api/v1/org/projects`, {
          headers: { ...bound, 'sec-fetch-site': site }
        })
        expect(api.status).toBe(403)
      }
      expect(seen).toHaveLength(0)
    })

    it('serves the CRM pages from the helper, framed only by Orca, with the scripts first', async () => {
      const page = await fetch(`${base}/sam-crm/dashboard`, {
        headers: { ...signedIn, 'sec-fetch-dest': 'iframe', accept: 'text/html' }
      })
      expect(page.status).toBe(200)
      const html = await page.text()
      expect(html).toContain('screen /sam-crm/dashboard')
      expect(html.indexOf('/sam-crm/__bind.js')).toBeGreaterThan(-1)
      expect(html.indexOf('/sam-crm/__bind.js')).toBeLessThan(html.indexOf('<title>'))
      expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'self'")
      expect(page.headers.get('set-cookie')).toBeNull()
    })

    it('serves the two small scripts without a sign-in', async () => {
      const bind = await fetch(`${base}/sam-crm/__bind.js`)
      expect(bind.status).toBe(200)
      expect(await bind.text()).toContain('x-orca-entry-bind')
      const notice = await fetch(`${base}/sam-crm/__notice.js`)
      expect(notice.status).toBe(200)
      expect(await notice.text()).toContain("can't be reached")
    })

    it('passes the CRM answer through and keeps the CRM credential on the server', async () => {
      const list = await fetch(`${base}/sam-crm/api/v1/org/projects`, { headers: bound })
      expect(list.status).toBe(200)
      expect(await list.json()).toEqual({ projects: [{ id: 'p1', name: 'Made-up project' }] })
      expect(seen[0].cookie).toBe(`crm_token=${TOKEN}`)
      // Nothing the CRM set (a cookie) and nothing of ours (the credential) reaches the page.
      expect(list.headers.get('set-cookie')).toBeNull()
      for (const [name, value] of list.headers) {
        expect(`${name}: ${value}`).not.toContain(TOKEN)
      }
    })

    it('passes a CRM refusal through unchanged', async () => {
      const refused = await fetch(`${base}/sam-crm/api/v1/org/invoices`, { headers: bound })
      expect(refused.status).toBe(403)
      expect(await refused.json()).toEqual({ error: 'Forbidden by the CRM' })
    })

    it('keeps the list of allowed CRM calls as Dev has it', async () => {
      for (const path of [
        '/v1/org/pairing',
        '/v1/admin/users',
        '/v1/auth/login',
        '/v1/org/orca/computer',
        '/v1/orca/sign-in'
      ]) {
        const response = await fetch(`${base}/sam-crm/api${path}`, { headers: bound })
        expect(response.status, path).toBe(404)
      }
      expect(seen).toHaveLength(0)
    })

    it('passes the Subscriptions page its own calls and never the lease routes', async () => {
      const csrf = (await (
        await fetch(`${base}/sam-crm/api/v1/auth/csrf-token`, { headers: bound })
      ).json()) as { csrfToken: string }
      for (const [method, path] of [
        ['GET', '/v1/org/claude-pool/me'],
        ['GET', '/v1/org/claude-pool/admin/overview'],
        ['PATCH', `/v1/org/claude-pool/admin/subscriptions/${ID}`],
        ['PUT', `/v1/org/claude-pool/admin/people/${ID}`],
        ['GET', '/v1/org/claude-subscriptions'],
        ['POST', '/v1/org/claude-subscriptions'],
        ['PATCH', `/v1/org/claude-subscriptions/${ID}`],
        ['DELETE', `/v1/org/claude-subscriptions/${ID}`]
      ]) {
        const response = await fetch(`${base}/sam-crm/api${path}`, {
          method,
          headers:
            method === 'GET'
              ? bound
              : {
                  ...bound,
                  origin: base,
                  'content-type': 'application/json',
                  'x-csrf-token': csrf.csrfToken
                },
          ...(method === 'GET' || method === 'DELETE' ? {} : { body: '{}' })
        })
        expect(response.status, `${method} ${path}`).toBe(200)
      }
      seen.length = 0
      for (const [method, path] of [
        // The pass (a credential for the service) and the open connection are the Orca server's own, never the page's.
        ['GET', '/v1/org/claude-pool/pass'],
        ['GET', '/v1/org/claude-pool/events'],
        ['GET', '/v1/org/claude-pool/leases'],
        ['POST', '/v1/org/claude-pool/leases'],
        ['POST', '/v1/org/claude-pool/leases/x/switch'],
        ['POST', '/v1/org/claude-pool/leases/x/usage'],
        ['DELETE', '/v1/org/claude-pool/leases/x'],
        ['GET', '/v1/org/claude-pool/admin/people/x'],
        ['GET', '/v1/org/claude-pool/admin/other'],
        ['GET', '/v1/org/claude-pool/admin/subscriptions/x/token'],
        ['POST', '/v1/org/claude-pool/me'],
        ['GET', '/v1/org/claude-subscriptions/mine/credential'],
        ['GET', '/v1/org/claude-subscriptions/mine'],
        ['PATCH', '/v1/org/claude-subscriptions/mine'],
        ['DELETE', '/v1/org/claude-subscriptions/mine'],
        ['GET', `/v1/org/claude-subscriptions/${ID}`],
        ['PATCH', '/v1/org/claude-subscriptions'],
        ['DELETE', '/v1/org/claude-subscriptions'],
        ['PUT', `/v1/org/claude-subscriptions/${ID}`],
        ['GET', `/v1/org/claude-subscriptions/${ID}/credential`],
        ['GET', '/v1/org/claude-subscriptions/caps'],
        ['GET', '/v1/org/claude-subscriptions/default-cap'],
        ['PUT', '/v1/org/claude-access/u-1'],
        ['GET', '/v1/org/claude-access'],
        ['GET', '/v1/org/claude-pool/%2e%2e/leases']
      ]) {
        const response = await fetch(`${base}/sam-crm/api${path}`, {
          method,
          headers: { ...bound, origin: base }
        })
        expect(response.status, `${method} ${path}`).toBe(404)
      }
      expect(seen).toHaveLength(0)
    })

    it('needs the CRM token of the page to change anything', async () => {
      const refused = await fetch(`${base}/sam-crm/api/v1/org/projects`, {
        method: 'POST',
        headers: {
          ...bound,
          origin: base,
          'content-type': 'application/json',
          'x-csrf-token': 'b'.repeat(64)
        },
        body: '{}'
      })
      expect(refused.status).toBe(403)
      const csrf = (await (
        await fetch(`${base}/sam-crm/api/v1/auth/csrf-token`, { headers: bound })
      ).json()) as {
        csrfToken: string
      }
      const created = await fetch(`${base}/sam-crm/api/v1/org/projects`, {
        method: 'POST',
        headers: {
          ...bound,
          origin: base,
          'content-type': 'application/json',
          'x-csrf-token': csrf.csrfToken
        },
        body: '{}'
      })
      expect(created.status).toBe(201)
      const post = seen.find((row) => row.method === 'POST')
      expect(post?.cookie).toContain(`crm_token=${TOKEN}`)
      expect(post?.cookie).toContain(`crm_csrf=${csrf.csrfToken}`)
    })

    /** A request as a listed name's visitor makes it (the server sees the name in Host). */
    function ask(
      host: string,
      path: string,
      init: { method?: string; headers?: Record<string, string>; body?: string } = {}
    ): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }> {
      return new Promise((resolve, reject) => {
        const url = new URL(base)
        const req = http.request(
          {
            host: url.hostname,
            port: url.port,
            path,
            method: init.method ?? 'GET',
            headers: { ...bound, host, ...init.headers }
          },
          (res) => {
            let text = ''
            res.on('data', (chunk) => (text += chunk))
            res.on('end', () =>
              resolve({ status: res.statusCode ?? 0, headers: res.headers, text })
            )
          }
        )
        req.on('error', reject)
        req.end(init.body)
      })
    }

    it('opens on a listed name with an https origin for the page and the calls', async () => {
      const status = await ask(LISTED, '/sam-crm/__status')
      expect(status.status).toBe(200)
      expect(JSON.parse(status.text)).toMatchObject({ ready: true })
      const page = await ask(LISTED, '/sam-crm/dashboard', {
        headers: { 'sec-fetch-dest': 'iframe', accept: 'text/html' }
      })
      expect(page.status).toBe(200)
      const csp = String(page.headers['content-security-policy'])
      expect(csp).toContain(`connect-src https://${LISTED}/sam-crm/`)
      expect(csp).toContain(`script-src 'unsafe-inline' https://${LISTED}/sam-crm/`)
      expect(csp).not.toContain('http://')
      expect(page.headers['x-frame-options']).toBe('SAMEORIGIN')
      const csrf = JSON.parse((await ask(LISTED, '/sam-crm/api/v1/auth/csrf-token')).text) as {
        csrfToken: string
      }
      const write = (origin: string) =>
        ask(LISTED, '/sam-crm/api/v1/org/projects', {
          method: 'POST',
          headers: {
            origin,
            'content-type': 'application/json',
            'x-csrf-token': csrf.csrfToken
          },
          body: '{}'
        })
      expect((await write(`https://${LISTED}`)).status).toBe(201)
      // The same change from a page of another origin, the http spelling of the name, or this computer itself.
      for (const origin of [`http://${LISTED}`, 'https://evil.example', base]) {
        expect((await write(origin)).status).toBe(403)
      }
    })

    it('refuses an unlisted name, an IP address and a forged Host, and says to sign in', async () => {
      for (const host of ['evil.example', 'orca-a.example.ts.net:16788', '100.64.0.7:16787']) {
        const status = await ask(host, '/sam-crm/__status')
        expect(status.status).toBe(401)
        expect(JSON.parse(status.text)).toMatchObject({ code: 'sign_in_required' })
        expect((await ask(host, '/sam-crm/api/v1/org/projects')).status).toBe(401)
        expect(
          (await ask(host, '/sam-crm/dashboard', { headers: { 'sec-fetch-dest': 'iframe' } }))
            .status
        ).toBe(401)
      }
    })

    it('tells a signed-out browser, on any address, to sign in with a code the page can read', async () => {
      for (const host of [new URL(base).host, LISTED]) {
        const status = await ask(host, '/sam-crm/__status', { headers: { cookie: 'orca_le_x=no' } })
        expect(status.status).toBe(401)
        expect(JSON.parse(status.text)).toEqual({
          error: `Sign in to ${APP_NAME} first.`,
          code: 'sign_in_required'
        })
      }
    })

    it('says plainly when the CRM cannot be reached, with the page still served', async () => {
      const offline = createCrmScreen({
        profile,
        entry: () => ({
          ...entry,
          crmSession: async (r) => ({
            ...(await entry.crmSession(r))!,
            crmUrl: 'http://127.0.0.1:9'
          })
        })
      })
      const listener = http.createServer(
        (request, response) => void offline.handle(request, response)
      )
      await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', resolve))
      const at = `http://127.0.0.1:${(listener.address() as AddressInfo).port}`
      try {
        const api = await fetch(`${at}/sam-crm/api/v1/org/projects`, { headers: bound })
        expect(api.status).toBe(502)
        const page = await fetch(`${at}/sam-crm/dashboard`, {
          headers: { ...signedIn, 'sec-fetch-dest': 'iframe' }
        })
        expect(page.status).toBe(200)
      } finally {
        await offline.close()
        await new Promise((resolve) => listener.close(resolve))
      }
    })

    it('starts the helper again after it stops, and never takes Orca down', async () => {
      const frame = { ...signedIn, 'sec-fetch-dest': 'iframe' }
      expect((await fetch(`${base}/sam-crm/ok`, { headers: frame })).status).toBe(200)
      const crashed = await fetch(`${base}/sam-crm/crash`, { headers: frame })
      expect(crashed.status).toBe(503)
      expect(await crashed.text()).toContain('could not start')
      await vi.waitFor(async () => {
        expect((await fetch(`${base}/sam-crm/again`, { headers: frame })).status).toBe(200)
      })
    })

    it('stops the CRM helper when nobody has used it for a while, and starts it again on the next page', async () => {
      const frame = { ...signedIn, 'sec-fetch-dest': 'iframe' }
      expect((await fetch(`${base}/sam-crm/one`, { headers: frame })).status).toBe(200)
      const pidFile = join(tmpdir(), 'crm-screen-fake.pid')
      const first = Number(readFileSync(pidFile, 'utf8'))
      const alive = (pid: number): boolean => {
        try {
          process.kill(pid, 0)
          return true
        } catch {
          return false
        }
      }
      expect(alive(first)).toBe(true)
      await vi.waitFor(() => expect(alive(first)).toBe(false), { timeout: 1800 })
      expect((await fetch(`${base}/sam-crm/two`, { headers: frame })).status).toBe(200)
      expect(alive(Number(readFileSync(pidFile, 'utf8')))).toBe(true)
    })

    it('signs out of Orca when the CRM screens sign out', async () => {
      const out = await fetch(`${base}/sam-crm/api/v1/auth/logout`, {
        method: 'POST',
        headers: { ...bound, origin: base, 'content-type': 'application/json' },
        body: '{}'
      })
      expect(out.status).toBe(200)
      expect(endCrmSession).toHaveBeenCalledWith('h1')
      expect(out.headers.get('set-cookie')).toContain('Max-Age=0')
    })

    it('leaves the Notes relay its own addresses', async () => {
      const handles = (url: string, method: string, referer?: string): Promise<boolean> =>
        screen.handles({ url, method, headers: referer ? { referer } : {} } as IncomingMessage)
      expect(await handles('/sam-crm/api/org/notes?entity_type=user', 'GET')).toBe(false)
      expect(await handles('/sam-crm/api/org/notes?entity_type=user', 'GET', 'http://x/orca')).toBe(
        false
      )
      expect(
        await handles('/sam-crm/api/v1/org/projects', 'GET', 'http://x/sam-crm/projects')
      ).toBe(true)
      expect(await handles('/sam-crm/api/v1/org/projects', 'GET')).toBe(true)
      expect(await handles('/sam-crm/dashboard', 'GET')).toBe(true)
      expect(await handles('/orca', 'GET')).toBe(false)
    })
  })
})
