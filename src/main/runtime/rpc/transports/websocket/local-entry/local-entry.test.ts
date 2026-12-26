import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hostAllowed, parseHostHeader, upgradeAllowed } from './local-entry-hosts'
import { createLocalEntry, type LocalEntry, type LocalEntryRuntime } from './local-entry'
import { SignInLimiter } from './local-entry-limiter'

type Account = { id: string; org: string; name: string; password: string }
const BIND = 'b'.repeat(43)
const BIND_HASH = createHash('sha256').update(BIND).digest('base64url')
const OWNER: Account = { id: 'u-owner', org: 'o-1', name: 'Test Owner', password: 'right-password' }
const OTHER: Account = {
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
  const state = { down: false, rejectAll: false, logins: 0 }
  const server = createServer((req, res) => {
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
          { 'Set-Cookie': `crm_token=${token}; Max-Age=600; HttpOnly` }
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

describe('hosts', () => {
  const policy = { hosts: ['pc.tail1.ts.net:16787'], strictHosts: true }
  it('accepts loopback, IP addresses and configured names only', () => {
    expect(parseHostHeader('LocalHost:16787')).toEqual({ name: 'localhost', port: '16787' })
    expect(hostAllowed('localhost:1', policy)).toBe(true)
    expect(hostAllowed('127.0.0.1:1', policy)).toBe(true)
    expect(hostAllowed('[::1]:1', policy)).toBe(true)
    expect(hostAllowed('100.64.0.2:16787', policy)).toBe(true)
    expect(hostAllowed('pc.tail1.ts.net:16787', policy)).toBe(true)
    expect(hostAllowed('attacker.example:16787', policy)).toBe(false)
    expect(hostAllowed('localhost.attacker.example', policy)).toBe(false)
    expect(hostAllowed(undefined, policy)).toBe(false)
  })
  it('refuses a socket opened by a page of another origin on a loopback host', () => {
    const loose = { hosts: [], strictHosts: false }
    expect(upgradeAllowed({ host: 'localhost:1', origin: 'http://localhost:1' }, loose)).toBe(true)
    expect(upgradeAllowed({ host: 'localhost:1', origin: 'https://evil.example' }, loose)).toBe(
      false
    )
    expect(upgradeAllowed({ host: 'localhost:1', origin: 'http://localhost:3000' }, loose)).toBe(
      false
    )
    expect(upgradeAllowed({ host: 'localhost:1', origin: 'null' }, loose)).toBe(false)
    expect(upgradeAllowed({ host: 'localhost:1' }, loose)).toBe(true)
    expect(upgradeAllowed({ host: 'pc.example:1', origin: 'https://evil.example' }, loose)).toBe(
      true
    )
  })
})

describe('local entry', () => {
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

  const sealer = {
    seal: (text: string) => Buffer.from(text).toString('base64'),
    unseal: (sealed: string) => Buffer.from(sealed, 'base64').toString()
  }
  const build = (withSealer = true): LocalEntry =>
    createLocalEntry({
      profile: dir,
      runtime: () => runtime,
      now: () => clock,
      sealer: withSealer ? sealer : null
    })

  function serve(target: LocalEntry, listenPort = 0): Promise<Server> {
    const server = createServer((req, res) => {
      if (target.guard(req, res)) {
        return
      }
      if (target.handles(req)) {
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
    dir = mkdtempSync(join(tmpdir(), 'local-entry-'))
    clock = Date.now()
    crm = fakeCrm()
    await new Promise<void>((resolve) => crm.server.listen(0, '127.0.0.1', resolve))
    crmUrl = `http://127.0.0.1:${(crm.server.address() as AddressInfo).port}`
    writeFileSync(
      join(dir, 'crm-entry.json'),
      JSON.stringify({ crmUrl, strictHosts: true, hosts: ['pc.ts.net:1'], graceMinutes: 10 })
    )
    minted = []
    revoked = []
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
    entryServer.close()
    crm.server.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('lets the confirmed owner in with a CRM sign-in alone and hands out a code, never a page of one', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    expect(signIn.status).toBe(200)
    expect(signIn.cookie).toMatch(/^orca_le_\d+=/)
    const connect = await post('/orca-connect', {}, withEntry(signIn))
    expect(connect.status).toBe(200)
    expect(connect.body).toEqual({ access: 'code-1' })
    expect(minted[0]).toBe(`ws://localhost:${port}|Browser (Test Owner)`)
  })

  it("names the cookie by port and needs the page's own bind value, so a copied cookie cannot make a device", async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    expect(signIn.cookie?.startsWith(`orca_le_${port}=`)).toBe(true)
    const cookieOnly = await post('/orca-connect', {}, { Cookie: signIn.cookie as string })
    expect(cookieOnly.status).toBe(401)
    const wrong = await post(
      '/orca-connect',
      {},
      { Cookie: signIn.cookie as string, 'x-orca-entry-bind': 'x'.repeat(43) }
    )
    expect(wrong.status).toBe(401)
    const otherPort = (signIn.cookie as string).replace(`orca_le_${port}`, 'orca_le_1')
    expect(
      (await post('/orca-connect', {}, { Cookie: otherPort, 'x-orca-entry-bind': BIND })).status
    ).toBe(401)
    expect(minted).toEqual([])
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(200)
  })

  it('refuses a sign-in that sends no bind hash, and never answers with the bind value', async () => {
    confirmOwner()
    expect(
      (await post('/orca-crm/sign-in', { username: 'owner', password: OWNER.password })).status
    ).toBe(400)
    const ok = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    expect(JSON.stringify(ok.body)).not.toContain(BIND)
    expect(ok.body).toEqual({ ok: true })
  })

  it('forbids framing of every answer while the entry is on', async () => {
    confirmOwner()
    const headers = await new Promise<Record<string, unknown>>((resolve) => {
      httpRequest(
        {
          host: '127.0.0.1',
          port,
          path: '/anything',
          method: 'GET',
          headers: { Host: `localhost:${port}` }
        },
        (res) => {
          res.resume()
          resolve(res.headers)
        }
      ).end()
    })
    expect(headers['x-frame-options']).toBe('DENY')
    expect(headers['content-security-policy']).toBe("frame-ancestors 'none'")
  })

  it('refuses a wrong password, another CRM account and an unconfirmed owner, and mints nothing', async () => {
    confirmOwner()
    expect(
      (
        await post('/orca-crm/sign-in', {
          username: 'owner',
          password: 'wrong',
          bindHash: BIND_HASH
        })
      ).status
    ).toBe(401)
    const other = await post('/orca-crm/sign-in', {
      username: 'other',
      password: OTHER.password,
      bindHash: BIND_HASH
    })
    expect(other.status).toBe(403)
    expect(other.body.code).toBe('not_owner')
    expect(other.cookie).toBeNull()
    expect((await post('/orca-connect', {})).status).toBe(401)
    rmSync(join(dir, 'local-entry', 'owner.json'))
    const unconfirmed = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    expect(unconfirmed.body.code).toBe('owner_not_confirmed')
    expect(unconfirmed.cookie).toBeNull()
    expect(minted).toEqual([])
    expect(entry.owners.pending().map((row) => row.userId)).toEqual([OWNER.id])
  })

  it('answers nothing to a page of another origin, a missing Origin, or a host nobody set up', async () => {
    confirmOwner()
    const hit = (headers: Record<string, string>) =>
      post(
        '/orca-crm/sign-in',
        { username: 'owner', password: OWNER.password, bindHash: BIND_HASH },
        headers
      )
    expect((await hit({ Origin: 'https://evil.example' })).status).toBe(403)
    expect((await hit({ Origin: 'http://localhost:9' })).status).toBe(403)
    expect((await hit({ 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403)
    expect(
      (await hit({ Host: `attacker.example:${port}`, Origin: `http://attacker.example:${port}` }))
        .status
    ).toBe(421)
    expect(crm.state.logins).toBe(0)
  })

  it('stops a parallel burst of wrong passwords at the fifth try', async () => {
    confirmOwner()
    const answers = await Promise.all(
      Array.from({ length: 30 }, () =>
        post('/orca-crm/sign-in', { username: 'owner', password: 'wrong', bindHash: BIND_HASH })
      )
    )
    expect(answers.filter((a) => a.status === 401)).toHaveLength(5)
    expect(answers.filter((a) => a.status === 429)).toHaveLength(25)
    expect(crm.state.logins).toBe(5)
  })

  it("forgives a correct sign-in, and counts another account's right password as a try", async () => {
    confirmOwner()
    for (let i = 0; i < 4; i += 1) {
      expect(
        (
          await post('/orca-crm/sign-in', {
            username: 'owner',
            password: 'wrong',
            bindHash: BIND_HASH
          })
        ).status
      ).toBe(401)
    }
    expect(
      (
        await post('/orca-crm/sign-in', {
          username: 'owner',
          password: OWNER.password,
          bindHash: BIND_HASH
        })
      ).status
    ).toBe(200)
    for (let i = 0; i < 5; i += 1) {
      expect(
        (
          await post('/orca-crm/sign-in', {
            username: 'owner',
            password: 'wrong',
            bindHash: BIND_HASH
          })
        ).status
      ).toBe(401)
    }
    expect(
      (
        await post('/orca-crm/sign-in', {
          username: 'owner',
          password: 'wrong',
          bindHash: BIND_HASH
        })
      ).status
    ).toBe(429)
    const other = await Promise.all(
      Array.from({ length: 8 }, () =>
        post('/orca-crm/sign-in', {
          username: 'other',
          password: OTHER.password,
          bindHash: BIND_HASH
        })
      )
    )
    expect(other.filter((a) => a.status === 403)).toHaveLength(5)
    expect(other.filter((a) => a.status === 429)).toHaveLength(3)
  })

  it('never has more than 8 sign-ins at the CRM at once, and the owner still gets in during a flood', async () => {
    confirmOwner()
    let now = 0
    let peak = 0
    const slow = createServer((req, res) => {
      now += 1
      peak = Math.max(peak, now)
      setTimeout(() => {
        now -= 1
        res.writeHead(401, { 'Content-Type': 'application/json' }).end('{}')
      }, 60)
      req.resume()
    })
    await new Promise<void>((resolve) => slow.listen(0, '127.0.0.1', resolve))
    writeFileSync(
      join(dir, 'crm-entry.json'),
      JSON.stringify({
        crmUrl: `http://127.0.0.1:${(slow.address() as AddressInfo).port}`,
        strictHosts: true,
        hosts: [],
        graceMinutes: 5
      })
    )
    const flood = Array.from({ length: 60 }, (_, i) =>
      post('/orca-crm/sign-in', { username: `flood-${i}`, password: 'x', bindHash: BIND_HASH })
    )
    const answers = await Promise.all(flood)
    expect(peak).toBeLessThanOrEqual(8)
    expect(answers.filter((a) => a.status === 401).length).toBeGreaterThan(0)
    expect(answers.every((a) => [401, 429].includes(a.status))).toBe(true)
    await new Promise<void>((resolve) => slow.close(() => resolve()))
    // The real CRM again, and the owner signs in while a smaller flood runs.
    writeFileSync(
      join(dir, 'crm-entry.json'),
      JSON.stringify({ crmUrl, strictHosts: true, hosts: [], graceMinutes: 5 })
    )
    const smaller = Array.from({ length: 10 }, (_, i) =>
      post('/orca-crm/sign-in', { username: `flood2-${i}`, password: 'x', bindHash: BIND_HASH })
    )
    const owner = post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    expect((await owner).status).toBe(200)
    await Promise.all(smaller)
  })

  it('with the name table full and the CRM queue full, new names are refused without asking the CRM and the owner still signs in', async () => {
    await new Promise<void>((resolve) => entryServer.close(() => resolve()))
    const limiter = new SignInLimiter(undefined, () => clock, undefined, 20)
    entry = createLocalEntry({ profile: dir, runtime: () => runtime, now: () => clock, limiter })
    confirmOwner()
    entryServer = await serve(entry)
    port = (entryServer.address() as AddressInfo).port
    const signedIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    expect(signedIn.status).toBe(200)
    for (let i = 0; i < 19; i += 1) {
      await post('/orca-crm/sign-in', {
        username: `made-up-${i}`,
        password: 'x',
        bindHash: BIND_HASH
      })
    }
    const before = crm.state.logins
    const guesses = await Promise.all(
      Array.from({ length: 60 }, () =>
        post('/orca-crm/sign-in', { username: 'some-new-name', password: 'x', bindHash: BIND_HASH })
      )
    )
    expect(guesses.every((g) => g.status === 429)).toBe(true)
    expect(crm.state.logins - before).toBe(0)
    const ownerGuesses = await Promise.all(
      Array.from({ length: 60 }, () =>
        post('/orca-crm/sign-in', { username: 'owner', password: 'wrong', bindHash: BIND_HASH })
      )
    )
    expect(ownerGuesses.filter((g) => g.status === 401).length).toBeLessThanOrEqual(5)
    expect(crm.state.logins - before).toBeLessThanOrEqual(6)
  })

  it('does not let half-sent bodies fill the server', async () => {
    await new Promise<void>((resolve) => entryServer.close(() => resolve()))
    entry = createLocalEntry({
      profile: dir,
      runtime: () => runtime,
      now: () => clock,
      bodyLimits: { timeoutMs: 300, maxConcurrent: 3 }
    })
    confirmOwner()
    entryServer = await serve(entry)
    port = (entryServer.address() as AddressInfo).port
    const halves = Array.from({ length: 3 }, () => {
      const req = httpRequest({
        host: '127.0.0.1',
        port,
        path: '/orca-crm/sign-in',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Host: `localhost:${port}`,
          Origin: `http://localhost:${port}`,
          'Content-Length': 500
        }
      })
      req.on('error', () => {})
      req.write('{"user')
      return req
    })
    await new Promise((resolve) => setTimeout(resolve, 100))
    const fourth = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: 'wrong',
      bindHash: BIND_HASH
    })
    expect(fourth.status).toBe(429)
    expect(fourth.body.code).toBe('busy')
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(halves.every((req) => req.destroyed)).toBe(true)
    expect(
      (
        await post('/orca-crm/sign-in', {
          username: 'owner',
          password: OWNER.password,
          bindHash: BIND_HASH
        })
      ).status
    ).toBe(200)
  })

  it('slows repeated wrong passwords', async () => {
    confirmOwner()
    for (let i = 0; i < 5; i += 1) {
      expect(
        (
          await post('/orca-crm/sign-in', {
            username: 'owner',
            password: 'wrong',
            bindHash: BIND_HASH
          })
        ).status
      ).toBe(401)
    }
    const blocked = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    expect(blocked.status).toBe(429)
    expect(crm.state.logins).toBe(5)
  })

  it('keeps a sign-in across a restart and removes the devices when the CRM stops standing behind it', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    await post('/orca-connect', {}, withEntry(signIn))
    await new Promise<void>((resolve) => entryServer.close(() => resolve()))
    entry = build()
    entryServer = await serve(entry, port)
    port = (entryServer.address() as AddressInfo).port
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(200)
    crm.state.rejectAll = true
    await entry.checkSessions()
    expect(revoked.sort()).toEqual(['dev-1', 'dev-2'])
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(401)
  })

  it('without a sealed credential a restored sign-in cannot be asked again, so it lives until its own expiry', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    await post('/orca-connect', {}, withEntry(signIn))
    await new Promise<void>((resolve) => entryServer.close(() => resolve()))
    entry = build(false)
    entryServer = await serve(entry, port)
    port = (entryServer.address() as AddressInfo).port
    crm.state.rejectAll = true
    await entry.checkSessions()
    expect(revoked).toEqual([])
    clock += 11 * 60_000
    await entry.checkSessions()
    expect(revoked).toEqual(['dev-1'])
  })

  it('keeps devices while the CRM is down for a while, then removes them, and mints no new one', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    await post('/orca-connect', {}, withEntry(signIn))
    crm.state.down = true
    clock += 5 * 60_000
    await entry.checkSessions()
    expect(revoked).toEqual([])
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(503)
    clock += 6 * 60_000
    await entry.checkSessions()
    expect(revoked).toEqual(['dev-1'])
  })

  it('shows who is signed in to the page and hands the CRM credential only to server-side callers', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    const get = (cookie?: string, bind?: string) =>
      new Promise<{ status: number; text: string }>((resolve) => {
        httpRequest(
          {
            host: '127.0.0.1',
            port,
            path: '/orca-auth/profile',
            headers: {
              Host: `localhost:${port}`,
              ...(cookie ? { Cookie: cookie } : {}),
              ...(bind ? { 'x-orca-entry-bind': bind } : {})
            }
          },
          (res) => {
            let text = ''
            res.on('data', (c) => (text += c))
            res.on('end', () => resolve({ status: res.statusCode ?? 0, text }))
          }
        ).end()
      })
    expect((await get()).status).toBe(401)
    // a copied cookie alone gets nothing: not the name, not the Notes credential, and cannot sign the owner out
    const cookieOnly = await get(signIn.cookie as string)
    expect(cookieOnly.status).toBe(401)
    expect(cookieOnly.text).not.toContain('Test Owner')
    const shown = await get(signIn.cookie as string, BIND)
    expect(shown.status).toBe(200)
    const profile = JSON.parse(shown.text) as Record<string, string>
    expect(profile.displayName).toBe('Test Owner')
    expect(profile.initials).toBe('TO')
    expect(shown.text).not.toMatch(/crm_token|t-u-owner/)
    const bare = {
      headers: { host: `localhost:${port}`, cookie: signIn.cookie as string }
    } as never
    expect(entry.crmToken(bare)).toBeNull()
    const fake = {
      headers: {
        host: `localhost:${port}`,
        cookie: signIn.cookie as string,
        'x-orca-entry-bind': BIND
      }
    } as never
    expect(entry.crmToken(fake)).toMatch(/^t-u-owner-/)
    expect((await post('/orca-crm/sign-out', {}, { Cookie: signIn.cookie as string })).status).toBe(
      401
    )
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(200)
    const foreign = {
      headers: {
        host: 'attacker.example',
        cookie: signIn.cookie as string,
        'x-orca-entry-bind': BIND
      }
    } as never
    expect(entry.crmToken(foreign)).toBeNull()
  })

  it('signs out: the devices of that sign-in are removed and the cookie no longer works', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    await post('/orca-connect', {}, withEntry(signIn))
    expect((await post('/orca-crm/sign-out', {}, withEntry(signIn))).status).toBe(200)
    expect(revoked).toEqual(['dev-1'])
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(401)
  })

  it('ends the sign-in when the owner is changed or forgotten', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    await post('/orca-connect', {}, withEntry(signIn))
    rmSync(join(dir, 'local-entry', 'owner.json'))
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(403)
    expect(revoked).toEqual(['dev-1'])
  })
})
