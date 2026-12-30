// Who the CRM screens (../crm-screen) let in: a sign-in made on one place (this computer itself, or exactly one listed name)
// opens the screens on that place only. Made-up accounts and a made-up CRM; the requests are what the server sees.
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalEntry, type LocalEntry } from './local-entry'
import { screenPlaceOf } from './local-entry-hosts'

const OWNER = { id: 'u-owner', org: 'o-1', name: 'Test Owner', password: 'right-password' }
const BIND = 'b'.repeat(43)
const BIND_HASH = createHash('sha256').update(BIND).digest('base64url')
const NAME_A = 'orca-a.example.ts.net:16787'
const NAME_B = 'orca-b.example.ts.net:16787'
const NAME_PLAIN = 'orca-c.example.ts.net'

function fakeCrm(): Server {
  const live = new Set<string>()
  let logins = 0
  return createServer((req, res) => {
    const json = (status: number, body: unknown, headers: Record<string, string> = {}): void => {
      res
        .writeHead(status, { 'Content-Type': 'application/json', ...headers })
        .end(JSON.stringify(body))
    }
    if (req.url === '/v1/auth/login' && req.method === 'POST') {
      req.resume()
      req.on('end', () => {
        logins += 1
        const token = `t-owner-${logins}`
        live.add(token)
        json(200, {}, { 'Set-Cookie': `crm_token=${token}; Max-Age=600; HttpOnly` })
      })
      return
    }
    const token = /crm_token=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? ''
    if (!live.has(token)) {
      return json(401, {})
    }
    if (req.url === '/v1/auth/me') {
      return json(200, { user: { id: OWNER.id, fullName: OWNER.name } })
    }
    return json(200, { userId: OWNER.id, organization: { id: OWNER.org } })
  })
}

describe('the places the CRM screens accept', () => {
  const policy = { hosts: [NAME_A, NAME_B, NAME_PLAIN], strictHosts: true }
  it('says http for this computer itself and https for a listed name, exactly', () => {
    expect(screenPlaceOf('localhost:16787', policy)).toEqual({
      origin: 'http://localhost:16787',
      sessionHost: undefined
    })
    expect(screenPlaceOf('127.0.0.1:16787', policy)?.origin).toBe('http://127.0.0.1:16787')
    expect(screenPlaceOf(NAME_A, policy)).toEqual({
      origin: `https://${NAME_A}`,
      sessionHost: NAME_A
    })
    expect(screenPlaceOf(NAME_A.toUpperCase(), policy)?.sessionHost).toBe(NAME_A)
    expect(screenPlaceOf(NAME_PLAIN, policy)?.origin).toBe(`https://${NAME_PLAIN}`)
  })
  it('refuses unlisted names, other ports, IP addresses and Hosts that are not plain', () => {
    for (const bad of [
      'evil.example',
      'evil.example:16787',
      'orca-a.example.ts.net',
      'orca-a.example.ts.net:16788',
      `x.${NAME_A}`,
      `${NAME_A}.evil.example`,
      '100.64.0.7:16787',
      '10.0.0.1',
      '[fd7a::1]:16787',
      'orca-a.example.ts.net:16787, evil.example',
      '',
      undefined
    ]) {
      expect(screenPlaceOf(bad, policy)).toBeNull()
    }
  })
})

describe('CRM screen access on every address', () => {
  let dir: string
  let crm: Server
  let server: Server
  let entry: LocalEntry
  let port: number
  let clock: number

  const confirmOwner = (userId = OWNER.id): void => {
    mkdirSync(join(dir, 'local-entry'), { recursive: true })
    writeFileSync(
      join(dir, 'local-entry', 'owner.json'),
      JSON.stringify({
        version: 1,
        userId,
        organizationId: OWNER.org,
        displayName: OWNER.name,
        confirmedAt: 1
      })
    )
  }

  function signIn(host: string): Promise<string> {
    const text = JSON.stringify({
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    const loopback = host.startsWith('localhost') || host.startsWith('127.')
    return new Promise((resolve, reject) => {
      const req = httpRequest(
        {
          host: '127.0.0.1',
          port,
          path: '/orca-crm/sign-in',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Host: host,
            Origin: `${loopback ? 'http' : 'https'}://${host}`,
            'Sec-Fetch-Site': 'same-origin',
            'Content-Length': Buffer.byteLength(text)
          }
        },
        (res) => {
          res.resume()
          res.on('end', () => {
            const set = res.headers['set-cookie']?.[0]
            return res.statusCode === 200 && set
              ? resolve(set.split(';')[0])
              : reject(new Error(`sign-in ${res.statusCode}`))
          })
        }
      )
      req.on('error', reject)
      req.end(text)
    })
  }

  /** What the server sees on a screen request: a Host, the sign-in's cookie and (usually) the page's second value. */
  const asked = (host: string | undefined, cookie: string, extra: Record<string, string> = {}) =>
    ({
      headers: { host, cookie, 'x-orca-entry-bind': BIND, ...extra }
    }) as unknown as IncomingMessage

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.UTC(2026, 0, 1))
    dir = mkdtempSync(join(tmpdir(), 'local-entry-screens-'))
    crm = fakeCrm()
    await new Promise<void>((resolve) => crm.listen(0, '127.0.0.1', resolve))
    writeFileSync(
      join(dir, 'crm-entry.json'),
      JSON.stringify({
        crmUrl: `http://127.0.0.1:${(crm.address() as AddressInfo).port}`,
        strictHosts: true,
        hosts: [NAME_A, NAME_B, NAME_PLAIN],
        graceMinutes: 10,
        claimOrganizations: [OWNER.org]
      })
    )
    clock = Date.now()
    entry = createLocalEntry({
      profile: dir,
      runtime: () => ({
        mint: () => ({ pairing: 'code', deviceId: 'dev-1' }),
        revoke: () => true
      }),
      now: () => clock,
      log: () => undefined
    })
    server = createServer(async (req, res) => {
      if (await entry.guard(req, res)) {
        return
      }
      if (await entry.handles(req)) {
        void entry.handle(req, res)
        return
      }
      res.writeHead(405).end()
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as AddressInfo).port
    confirmOwner()
  })

  afterEach(() => {
    vi.useRealTimers()
    server.close()
    crm.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('opens the screens on the listed name the sign-in was made on, with an https origin', async () => {
    const cookie = await signIn(NAME_A)
    expect(cookie).toMatch(/^__Host-orca_le_16787=/)
    const request = asked(NAME_A, cookie)
    const info = await entry.crmSession(request)
    expect(info).toMatchObject({ userId: OWNER.id, organizationId: OWNER.org, bound: true })
    expect(info?.token).toMatch(/^t-owner-/)
    expect(await entry.crmOrigin(request)).toBe(`https://${NAME_A}`)
    // The calls need the page's second value; the page and asset loads do not carry it.
    expect(
      (await entry.crmSession(asked(NAME_A, cookie, { 'x-orca-entry-bind': 'x'.repeat(43) })))
        ?.bound
    ).toBe(false)
  })

  it('keeps a listed name without a port working, and an upper-case Host the same name', async () => {
    const cookie = await signIn(NAME_PLAIN)
    expect(cookie).toMatch(/^__Host-orca_le_443=/)
    expect(await entry.crmSession(asked(NAME_PLAIN, cookie))).not.toBeNull()
    expect(await entry.crmSession(asked(NAME_PLAIN.toUpperCase(), cookie))).not.toBeNull()
  })

  it('opens the screens on this computer itself for a sign-in made there, with an http origin', async () => {
    const host = `localhost:${port}`
    const cookie = await signIn(host)
    expect(cookie).toMatch(new RegExp(`^orca_le_${port}=`))
    expect(await entry.crmSession(asked(host, cookie))).not.toBeNull()
    expect(await entry.crmOrigin(asked(host, cookie))).toBe(`http://${host}`)
    expect(
      await entry.crmSession(asked(`127.0.0.1:${port}`, cookie.replace('localhost', '127.0.0.1')))
    ).not.toBeNull()
  })

  it('never lets a sign-in of one name work on another name', async () => {
    const cookie = await signIn(NAME_A)
    // The same cookie, shown on the other listed name (same port, so the same cookie name).
    expect(await entry.crmSession(asked(NAME_B, cookie))).toBeNull()
    expect(await entry.crmSession(asked(NAME_PLAIN, cookie.replace('16787', '443')))).toBeNull()
  })

  it('never lets a listed-name sign-in work on loopback, nor a loopback sign-in on a listed name', async () => {
    const named = await signIn(NAME_A)
    const value = named.slice(named.indexOf('=') + 1)
    // The name's session value under the loopback cookie name, on loopback.
    expect(
      await entry.crmSession(asked(`localhost:${port}`, `orca_le_${port}=${value}`))
    ).toBeNull()
    expect(await entry.crmSession(asked('127.0.0.1:16787', `orca_le_16787=${value}`))).toBeNull()

    const local = await signIn(`localhost:${port}`)
    const localValue = local.slice(local.indexOf('=') + 1)
    // The loopback session's value under the __Host- name, on a listed name.
    expect(await entry.crmSession(asked(NAME_A, `__Host-orca_le_16787=${localValue}`))).toBeNull()
    expect(await entry.crmSession(asked(NAME_B, `__Host-orca_le_16787=${localValue}`))).toBeNull()
  })

  it('refuses unlisted names, IP addresses, forged Hosts and other ports with a good cookie', async () => {
    const cookie = await signIn(NAME_A)
    const value = cookie.slice(cookie.indexOf('=') + 1)
    for (const host of [
      'evil.example',
      'evil.example:16787',
      'orca-a.example.ts.net:16788',
      `x.${NAME_A}`,
      '100.64.0.7:16787',
      '[fd7a::1]:16787',
      `${NAME_A}, evil.example`,
      undefined
    ]) {
      for (const name of [
        '__Host-orca_le_16787',
        '__Host-orca_le_443',
        'orca_le_16787',
        'orca_le_80'
      ]) {
        const request = asked(host, `${name}=${value}`)
        expect(await entry.crmSession(request)).toBeNull()
        expect(await entry.crmOrigin(request)).toBeNull()
      }
    }
  })

  it('refuses a request that came through Funnel, with no cookie, and two cookies of one name', async () => {
    const cookie = await signIn(NAME_A)
    expect(
      await entry.crmSession(asked(NAME_A, cookie, { 'tailscale-funnel-request': '?1' }))
    ).toBeNull()
    expect(
      await entry.crmSession({ headers: { host: NAME_A } } as unknown as IncomingMessage)
    ).toBeNull()
    expect(await entry.crmSession(asked(NAME_A, `${cookie}; ${cookie}`))).toBeNull()
  })

  it('refuses a sign-in whose person is no longer the owner, and one that has expired', async () => {
    const cookie = await signIn(NAME_A)
    expect(await entry.crmSession(asked(NAME_A, cookie))).not.toBeNull()
    clock += 48 * 3_600_000
    expect(await entry.crmSession(asked(NAME_A, cookie))).toBeNull()
    clock = Date.now()

    const again = await signIn(NAME_A)
    expect(await entry.crmSession(asked(NAME_A, again))).not.toBeNull()
    confirmOwner('u-someone-else')
    expect(await entry.crmSession(asked(NAME_A, again))).toBeNull()
  })

  it('serves nothing without the switch file, and the sign-in is gone after sign-out', async () => {
    const cookie = await signIn(NAME_A)
    const info = await entry.crmSession(asked(NAME_A, cookie))
    expect(info).not.toBeNull()
    await entry.endCrmSession(info!.hash)
    expect(await entry.crmSession(asked(NAME_A, cookie))).toBeNull()
    expect(await entry.crmSessionAlive(info!.hash)).toBe(false)
    rmSync(join(dir, 'crm-entry.json'))
    expect(await entry.crmSession(asked(NAME_A, cookie))).toBeNull()
    expect(await entry.crmOrigin(asked(NAME_A, cookie))).toBeNull()
  })

  it('leaves the owner sign-in the Claude subscription code uses as it was, whatever name made it', async () => {
    expect(await entry.ownerCrmState()).toEqual({ credential: null, waiting: false })
    await signIn(NAME_A)
    const state = await entry.ownerCrmState()
    expect(state.credential).toMatchObject({ displayName: OWNER.name })
    expect(state.credential?.cookie).toMatch(/^crm_token=t-owner-/)
  })
})
