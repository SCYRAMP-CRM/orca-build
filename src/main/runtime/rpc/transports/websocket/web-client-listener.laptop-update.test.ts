// Why: a laptop that has the CRM sign-in on (crm-entry.json) must still reach the laptop launcher's own updater.
// The entry takes /orca-update before the web client is asked; it knows only the PC's update service and answered 404.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import {
  createServer,
  request as httpRequest,
  type IncomingHttpHeaders,
  type Server
} from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { takeLaptopUpdateRequestHandler } from '../../../../orcad/host-runtime/orcad-laptop-update-http'
import { createWebClientListener } from './web-client-listener'

const TOKEN = 'c'.repeat(64)
const CURRENT = 'a'.repeat(40)
const LATEST = 'b'.repeat(40)

type Reply = { status: number; headers: IncomingHttpHeaders; body: string }

describe('/orca-update with the CRM entry on', () => {
  let profile: string
  let root: string
  let broker: Server
  let brokerSeen: { url: string; token: string | string[] | undefined; body: string }[]
  let front: Server
  let port: number
  let listener: ReturnType<typeof createWebClientListener>
  const previousProfile = process.env.ORCA_USER_DATA

  const entryOn = (extra: Record<string, unknown> = {}): void =>
    writeFileSync(
      join(profile, 'crm-entry.json'),
      JSON.stringify({ crmUrl: 'http://127.0.0.1:9', claimOrganizations: ['org-made-up'], ...extra })
    )
  const entryOff = (): void => rmSync(join(profile, 'crm-entry.json'), { force: true })

  async function listen(server: Server): Promise<number> {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    return (server.address() as AddressInfo).port
  }

  beforeAll(async () => {
    profile = mkdtempSync(join(tmpdir(), 'laptop-update-entry-'))
    root = mkdtempSync(join(tmpdir(), 'laptop-update-web-'))
    mkdirSync(join(root, 'assets'))
    writeFileSync(join(root, 'web-index.html'), '<html>page</html>')
    process.env.ORCA_USER_DATA = profile
    brokerSeen = []
    broker = createServer((request, response) => {
      let body = ''
      request.on('data', (chunk) => (body += chunk))
      request.on('end', () => {
        brokerSeen.push({ url: request.url ?? '', token: request.headers['x-orca-update-token'], body })
        response.writeHead(200, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ current: CURRENT, latest: LATEST, phase: 'idle', source: 'laptop' }))
      })
    })
    const brokerPort = await listen(broker)
    const env = { ORCA_LAPTOP_UPDATE_PORT: String(brokerPort), ORCA_LAPTOP_UPDATE_TOKEN: TOKEN }
    const handleRequest = takeLaptopUpdateRequestHandler('127.0.0.1', env)
    expect(handleRequest).toBeDefined()
    listener = createWebClientListener({ root, handleRequest })
    front = createServer(listener)
    port = await listen(front)
  })

  afterAll(() => {
    listener.close()
    front.close()
    broker.close()
    rmSync(profile, { recursive: true, force: true })
    rmSync(root, { recursive: true, force: true })
    if (previousProfile === undefined) {
      delete process.env.ORCA_USER_DATA
    } else {
      process.env.ORCA_USER_DATA = previousProfile
    }
  })

  afterEach(() => {
    brokerSeen.length = 0
    entryOff()
  })

  const call = (
    path: string,
    options: { method?: string; headers?: Record<string, string>; body?: string; origin?: string | null } = {}
  ): Promise<Reply> =>
    new Promise((resolve, reject) => {
      const body = options.body ?? '{}'
      const headers: Record<string, string | number> = {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        ...options.headers
      }
      if (options.origin !== null) {
        headers.Origin = options.origin ?? `http://127.0.0.1:${port}`
      }
      const outgoing = httpRequest({ host: '127.0.0.1', port, path, method: options.method ?? 'POST', headers }, (reply) => {
        let text = ''
        reply.on('data', (chunk) => (text += chunk))
        reply.on('end', () => resolve({ status: reply.statusCode ?? 0, headers: reply.headers, body: text }))
      })
      outgoing.once('error', reject)
      outgoing.end(body)
    })

  for (const [label, setUp] of [
    ['without crm-entry.json', entryOff],
    ['with crm-entry.json', () => entryOn()]
  ] as const) {
    describe(label, () => {
      it('answers status, check and apply from the laptop updater and never shows the token', async () => {
        setUp()
        for (const path of [
          '/orca-update?action=status',
          '/orca-update?action=check',
          `/orca-update?action=apply&commit=${LATEST}`
        ]) {
          const reply = await call(path)
          expect(reply.status, path).toBe(200)
          expect(JSON.parse(reply.body)).toEqual({ current: CURRENT, latest: LATEST, phase: 'idle', source: 'laptop' })
          expect(reply.body).not.toContain(TOKEN)
          expect(JSON.stringify(reply.headers)).not.toContain(TOKEN)
        }
        expect(brokerSeen.map((seen) => [seen.url, seen.token, seen.body])).toEqual([
          ['/orca-update?action=status', TOKEN, '{}'],
          ['/orca-update?action=check', TOKEN, '{}'],
          [`/orca-update?action=apply&commit=${LATEST}`, TOKEN, '{}']
        ])
      })

      {
        it('refuses what is not a plain local request, a POST with the empty body, or a made-up action, without asking the updater', async () => {
          setUp()
          const refused: Reply[] = [
            await call('/orca-update?action=status', { origin: 'http://127.0.0.1:1' }),
            await call('/orca-update?action=status', { origin: null }),
            await call('/orca-update?action=status', { headers: { 'X-Forwarded-For': '203.0.113.9' } }),
            await call('/orca-update?action=status', { headers: { Via: '1.1 proxy' } }),
            await call('/orca-update?action=status', { headers: { 'Tailscale-User-Login': 'someone@example.test' } }),
            await call('/orca-update?action=status', { headers: { 'Sec-Fetch-Site': 'cross-site' } }),
            await call('/orca-update?action=status', { headers: { Host: 'example.test' } }),
            await call('/orca-update?action=status', { body: '{"a":1}' }),
            await call('/orca-update?action=status', { method: 'GET' }),
            await call('/orca-update?action=restart'),
            await call(`/orca-update?action=apply&commit=main`),
            await call(`/orca-update?action=apply&commit=${LATEST}&x=1`)
          ]
          expect(refused.map((reply) => reply.status >= 400)).toEqual(refused.map(() => true))
          expect(refused.some((reply) => reply.status === 200)).toBe(false)
          expect(brokerSeen).toEqual([])
          for (const reply of refused) {
            expect(reply.body).not.toContain(TOKEN)
          }
        })
      }
    })
  }

  it('leaves the entry its own paths and the page its files', async () => {
    entryOn()
    const page = await call('/web-index.html', { method: 'GET', body: '' })
    expect(page.status).toBe(200)
    expect(page.body).toContain('page')
    // A request the entry owns is still the entry's: it answers (sign-out has no session to end), the laptop updater is not asked.
    const signOut = await call('/orca-crm/sign-out')
    expect(signOut.status).toBeLessThan(500)
    expect(brokerSeen).toEqual([])
  })
})

describe('/orca-update on a server the laptop launcher did not start (the PC)', () => {
  it('keeps the entry answer: no PC update service known is a 404', async () => {
    const profile = mkdtempSync(join(tmpdir(), 'pc-update-entry-'))
    const root = mkdtempSync(join(tmpdir(), 'pc-update-web-'))
    writeFileSync(join(root, 'web-index.html'), '<html></html>')
    writeFileSync(join(profile, 'crm-entry.json'), JSON.stringify({ crmUrl: 'http://127.0.0.1:9' }))
    const before = process.env.ORCA_USER_DATA
    process.env.ORCA_USER_DATA = profile
    // A second module instance: the entry of the first describe is cached for the first profile.
    const { vi } = await import('vitest')
    vi.resetModules()
    const { createWebClientListener: fresh } = await import('./web-client-listener')
    const listener = fresh({ root })
    const server = createServer(listener)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as AddressInfo).port
    const reply = await new Promise<number>((resolve, reject) => {
      const outgoing = httpRequest(
        { host: '127.0.0.1', port, path: '/orca-update?action=status', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': 2, Origin: `http://127.0.0.1:${port}` } },
        (response) => {
          response.resume()
          response.on('end', () => resolve(response.statusCode ?? 0))
        }
      )
      outgoing.once('error', reject)
      outgoing.end('{}')
    })
    expect(reply).toBe(404)
    listener.close()
    server.close()
    rmSync(profile, { recursive: true, force: true })
    rmSync(root, { recursive: true, force: true })
    process.env.ORCA_USER_DATA = before
  })
})
