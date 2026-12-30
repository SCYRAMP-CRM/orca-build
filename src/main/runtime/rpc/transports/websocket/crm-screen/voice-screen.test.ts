import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { createServer, request as httpRequest, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createVoiceScreen, type VoiceScreenOptions } from './voice-screen'
import type { OwnerCrmCredential } from '../local-entry/local-entry'

// A stand-in voice service: says it is ready, records who started it and how, answers the three routes, ends when its input closes.
const RUNNER = `
import { createServer } from 'node:http'
import { appendFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
const folder = path.dirname(process.argv[process.argv.indexOf('--config') + 1])
writeFileSync(path.join(folder, 'runner.pid'), String(process.pid))
writeFileSync(path.join(folder, 'runner.argv'), JSON.stringify(process.argv.slice(2)))
const server = createServer((req, res) => {
  let body = ''
  req.on('data', (d) => (body += d))
  req.on('end', () => {
    if (req.method === 'POST' && req.url === '/orca-voice/api/end') appendFileSync(path.join(folder, 'ended.log'), body + '\\n')
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ path: req.url, call: false, cookie: req.headers.cookie ?? null }))
  })
})
server.listen(0, '127.0.0.1', () => console.log(JSON.stringify({ ready: true, port: server.address().port })))
process.stdin.on('end', () => process.exit(0))
process.stdin.resume()
`

type Fake = { hash: string; bound: boolean } | null
const folders: string[] = []
const servers: Server[] = []
const screens: ReturnType<typeof createVoiceScreen>[] = []

afterEach(async () => {
  for (const screen of screens.splice(0)) {
    screen.close()
  }
  for (const server of servers.splice(0)) {
    await new Promise((done) => server.close(done))
  }
  for (const folder of folders.splice(0)) {
    if (existsSync(join(folder, 'runner.pid'))) {
      await waitFor(() => !alive(pidOf(folder)))
    }
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  }
})

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
const pidOf = (folder: string): number => Number(readFileSync(join(folder, 'runner.pid'), 'utf8'))
const waitFor = async (check: () => boolean, ms = 4000): Promise<void> => {
  await vi.waitFor(() => expect(check()).toBe(true), { timeout: ms, interval: 25 })
}

async function rig(extra: Partial<VoiceScreenOptions> = {}, enabled = true) {
  const folder = mkdtempSync(join(tmpdir(), 'voice-screen-'))
  folders.push(folder)
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'runner.mjs'), RUNNER)
  writeFileSync(join(folder, 'voice.json'), '{}')
  const routeFile = join(folder, 'route.mjs')
  const routeSource = pathToFileURL(join(process.cwd(), 'config/voice-layer/voice-route.mjs')).href
  writeFileSync(
    routeFile,
    `
import { appendFileSync } from 'node:fs'
import { createVoiceRoute as createRoute } from ${JSON.stringify(routeSource)}
export function createVoiceRoute(args) {
  const route = createRoute(args)
  return {
    ...route,
    revoked(session) {
      appendFileSync(${JSON.stringify(join(folder, 'revocations.log'))}, session.hash + '\\n')
      return route.revoked(session)
    }
  }
}
`
  )
  const ended: ((credential: OwnerCrmCredential) => void)[] = []
  let current: Fake = { hash: 'sign-in-1', bound: true }
  let origin = ''
  const screen = createVoiceScreen({
    profile: folder,
    entry: () => ({
      enabled: async () => enabled,
      crmSession: async () =>
        current
          ? {
              ...current,
              token: 'fixture-token',
              crmUrl: 'https://crm.invalid',
              organizationId: 'fixture-org',
              userId: 'fixture-user',
              displayName: 'Fixture Owner'
            }
          : null,
      crmSessionAlive: async (hash: string) => current?.hash === hash,
      crmOrigin: async () => origin,
      onSessionEnded: (listener) => {
        ended.push(listener)
        return () => ended.splice(ended.indexOf(listener), 1)
      }
    }),
    files: {
      route: routeFile,
      runner: join(folder, 'runner.mjs')
    },
    runnerArgs: [],
    log: () => {},
    ...extra
  })
  screens.push(screen)
  const server = createServer(async (request, response) => {
    if (await screen.handles(request)) {
      void screen.handle(request, response)
    } else {
      response.writeHead(418).end()
    }
  })
  servers.push(server)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const port = (server.address() as { port: number }).port
  origin = `http://127.0.0.1:${port}`
  const ask = (
    path: string,
    init: { method?: string; headers?: Record<string, string> } = {}
  ): Promise<{ status: number; body: unknown; headers: Record<string, unknown> }> =>
    new Promise((done, fail) => {
      const req = httpRequest(
        { hostname: '127.0.0.1', port, path, method: init.method ?? 'GET', headers: init.headers },
        (res) => {
          let text = ''
          res.on('data', (part) => (text += part))
          res.on('end', () =>
            done({
              status: res.statusCode ?? 0,
              body: text ? JSON.parse(text) : null,
              headers: res.headers
            })
          )
        }
      )
      req.on('error', fail)
      req.end(init.method === 'POST' ? '{}' : undefined)
    })
  const offer = (headers: Record<string, string> = {}) =>
    ask('/orca-voice/api/offer', {
      method: 'POST',
      headers: {
        origin,
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
        ...headers
      }
    })
  return {
    folder,
    ask,
    offer,
    screen,
    origin: () => origin,
    signIn: (value: Fake) => {
      current = value
    },
    endSignIn: (id: string) =>
      ended.forEach((listener) =>
        listener({
          id,
          cookie: 'fixture-cookie',
          crmUrl: 'https://crm.invalid',
          serviceUrl: null,
          displayName: 'Fixture Owner'
        })
      )
  }
}

describe('the voice route inside the server', () => {
  it('answers only the voice’s own addresses, and only while the CRM entry is on', async () => {
    const on = await rig()
    expect((await on.ask('/elsewhere')).status).toBe(418)
    const off = await rig({}, false)
    expect((await off.ask('/orca-voice/status')).status).toBe(418)
  })

  it('refuses someone who is not signed in, and starts nothing for them', async () => {
    const r = await rig()
    r.signIn(null)
    expect((await r.ask('/orca-voice/status')).body).toEqual({ voice: false })
    const refused = await r.offer()
    expect(refused.status).toBe(401)
    expect(refused.body).toMatchObject({ code: 'sign_in_required' })
    expect((await r.ask('/orca-voice/api/options')).status).toBe(401)
    expect(existsSync(join(r.folder, 'runner.pid'))).toBe(false)
  })

  it('refuses a request that lacks the page’s own value, or comes from another site', async () => {
    const r = await rig()
    r.signIn({ hash: 'sign-in-1', bound: false })
    const unbound = await r.offer()
    expect(unbound.status).toBe(401)
    expect(unbound.headers['x-orca-bind']).toBe('required')
    expect((await r.ask('/orca-voice/status')).body).toEqual({ voice: false })
    r.signIn({ hash: 'sign-in-1', bound: true })
    expect((await r.offer({ 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await r.offer({ origin: 'https://other.example' })).status).toBe(403)
    expect(existsSync(join(r.folder, 'runner.pid'))).toBe(false)
  })

  it('signed in: the first call starts the voice service, and nothing of the sign-in goes to it', async () => {
    const r = await rig()
    expect((await r.ask('/orca-voice/status')).body).toMatchObject({ voice: true })
    expect(existsSync(join(r.folder, 'runner.pid'))).toBe(false) // asking starts nothing
    const answered = await r.offer({ cookie: 'secret=1' })
    expect(answered.status).toBe(200)
    expect(answered.body).toEqual({ path: '/orca-voice/api/offer', call: false, cookie: null })
    expect(alive(pidOf(r.folder))).toBe(true)
    expect((await r.ask('/orca-voice/api/options')).status).toBe(200)
    expect((await r.ask('/orca-voice/test/say')).status).toBe(404)
  })

  it('starts the release’s own runner with Claude lent by this server, never a token or a path from the settings file', async () => {
    const r = await rig({ runnerArgs: undefined })
    await r.offer()
    const argv = JSON.parse(readFileSync(join(r.folder, 'runner.argv'), 'utf8')) as string[]
    expect(argv).toEqual(
      expect.arrayContaining(['--claude-from-orca', '--orca-user-data', r.folder])
    )
    expect(argv.join(' ')).not.toMatch(/sk-ant|token/i)
  })

  it('stops the voice service after it has been idle, and leaves no process behind', async () => {
    const r = await rig({ idleMs: 150, checkMs: 60 })
    await r.offer()
    const pid = pidOf(r.folder)
    expect(alive(pid)).toBe(true)
    await waitFor(() => !alive(pid))
    // The next call starts a new one.
    await r.offer()
    expect(alive(pidOf(r.folder))).toBe(true)
  })

  it('stops the voice service when the server stops', async () => {
    const r = await rig()
    await r.offer()
    const pid = pidOf(r.folder)
    expect(alive(pid)).toBe(true)
    r.screen.close()
    await waitFor(() => !alive(pid))
  })

  it('ends the talk a sign-in began when that sign-in ends', async () => {
    const r = await rig()
    await r.offer()
    r.endSignIn('sign-in-1')
    await waitFor(() => existsSync(join(r.folder, 'ended.log')))
    expect(readFileSync(join(r.folder, 'ended.log'), 'utf8')).toContain('"all":true')
    // Another sign-in ending is not this talk's.
    rmSync(join(r.folder, 'ended.log'))
    await r.offer()
    r.endSignIn('someone-else')
    expect(readFileSync(join(r.folder, 'revocations.log'), 'utf8').trim()).toBe('sign-in-1')
    expect(existsSync(join(r.folder, 'ended.log'))).toBe(false)
  })
})
