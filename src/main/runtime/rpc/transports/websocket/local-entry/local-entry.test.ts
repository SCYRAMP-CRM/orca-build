import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer, request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hostAllowed, parseHostHeader, upgradeAllowed } from './local-entry-hosts'
import { createLocalEntry, type LocalEntry, type LocalEntryRuntime } from './local-entry'
import { SignInLimiter } from './local-entry-limiter'
import { OwnerStore } from './local-entry-store'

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
  let logged: string[]

  const sealer = {
    seal: (text: string) => Buffer.from(text).toString('base64'),
    unseal: (sealed: string) => Buffer.from(sealed, 'base64').toString()
  }
  const build = (withSealer = true): LocalEntry =>
    createLocalEntry({
      profile: dir,
      runtime: () => runtime,
      now: () => clock,
      sealer: withSealer ? sealer : null,
      log: (line) => logged.push(line)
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
      JSON.stringify({
        crmUrl,
        strictHosts: true,
        hosts: ['pc.ts.net:1'],
        graceMinutes: 10,
        claimOrganizations: [OWNER.org]
      })
    )
    minted = []
    revoked = []
    logged = []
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

  it('refuses a wrong password and another CRM account, and mints nothing', async () => {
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
    expect(minted).toEqual([])
  })

  describe('the first local sign-in claims a computer without an owner', () => {
    const ownerFile = (): string => join(dir, 'local-entry', 'owner.json')
    const signInAs = (account: Account, name: string, headers: Record<string, string> = {}) =>
      post(
        '/orca-crm/sign-in',
        { username: name, password: account.password, bindHash: BIND_HASH },
        headers
      )
    const recorded = (): Record<string, unknown> => JSON.parse(readFileSync(ownerFile(), 'utf8'))

    it('makes the first successful local sign-in the owner and opens Orca in the same request', async () => {
      expect(existsSync(ownerFile())).toBe(false)
      const first = await signInAs(OWNER, 'owner')
      expect(first.status).toBe(200)
      expect(first.body).toEqual({ ok: true })
      expect(recorded()).toMatchObject({ userId: OWNER.id, organizationId: OWNER.org })
      // The same request already gave a working sign-in: Orca opens, no second try, no command.
      const connect = await post('/orca-connect', {}, withEntry(first))
      expect(connect.status).toBe(200)
      expect(minted).toHaveLength(1)
      const profile = await new Promise<number>((resolve) =>
        httpRequest(
          {
            host: '127.0.0.1',
            port,
            path: '/orca-auth/profile',
            headers: { Host: `localhost:${port}`, ...withEntry(first) }
          },
          (res) => (res.resume(), resolve(res.statusCode ?? 0))
        ).end()
      )
      expect(profile).toBe(200)
      expect(
        readdirSync(join(dir, 'local-entry')).filter((name) => name.includes('.claim'))
      ).toEqual([])
    })

    it('lets the same account sign out and in again, and keeps the owner across a restart', async () => {
      const first = await signInAs(OWNER, 'owner')
      await post('/orca-crm/sign-out', {}, withEntry(first))
      const again = await signInAs(OWNER, 'owner')
      expect(again.status).toBe(200)
      expect(logged).toHaveLength(1)
      entryServer.close()
      entry = build()
      entryServer = await serve(entry, port)
      expect((await signInAs(OWNER, 'owner')).status).toBe(200)
      expect((await signInAs(OTHER, 'other')).status).toBe(403)
      expect(recorded()).toMatchObject({ userId: OWNER.id })
      expect(logged).toHaveLength(1)
    })

    it('never replaces a recorded owner; another account gets a plain not_owner and the record is not touched', async () => {
      confirmOwner()
      const before = readFileSync(ownerFile(), 'utf8')
      const other = await signInAs(OTHER, 'other')
      expect(other.status).toBe(403)
      expect(other.body).toEqual({ code: 'not_owner' })
      expect(other.cookie).toBeNull()
      expect((await signInAs(OWNER, 'owner')).status).toBe(200)
      expect(readFileSync(ownerFile(), 'utf8')).toBe(before)
      expect(logged).toEqual([])
    })

    it('after the first account claims, a second account is refused', async () => {
      expect((await signInAs(OWNER, 'owner')).status).toBe(200)
      const other = await signInAs(OTHER, 'other')
      expect(other.status).toBe(403)
      expect(other.body.code).toBe('not_owner')
      expect(recorded()).toMatchObject({ userId: OWNER.id })
    })

    it('lets exactly one of two first sign-ins at the same moment win', async () => {
      for (let round = 0; round < 5; round += 1) {
        rmSync(join(dir, 'local-entry'), { recursive: true, force: true })
        logged.length = 0
        const results = await Promise.all([signInAs(OWNER, 'owner'), signInAs(OTHER, 'other')])
        const winners = results.filter((result) => result.status === 200)
        const losers = results.filter((result) => result.status === 403)
        expect(winners).toHaveLength(1)
        expect(losers).toHaveLength(1)
        expect(losers[0].body.code).toBe('not_owner')
        expect(losers[0].cookie).toBeNull()
        const winner = results[0].status === 200 ? OWNER : OTHER
        expect(recorded()).toMatchObject({ userId: winner.id })
        expect(logged).toHaveLength(1)
      }
    })

    it('writes the owner record create-only: of many callers one claims, the rest see it, and the file is never partial', () => {
      const store = new OwnerStore(dir)
      const results = Array.from({ length: 12 }, (_, index) =>
        new OwnerStore(dir).claim(
          { userId: `u-${index}`, organizationId: 'o', displayName: `n-${index}` },
          index
        )
      )
      expect(results.filter((result) => result === 'claimed')).toHaveLength(1)
      expect(results.filter((result) => result === 'exists')).toHaveLength(11)
      expect(store.state().kind).toBe('owner')
      expect(readdirSync(join(dir, 'local-entry')).sort()).toEqual(['owner.json'])
    })

    it('treats an unreadable or damaged owner record as a refusal, never as "no owner"', async () => {
      mkdirSync(join(dir, 'local-entry'), { recursive: true })
      for (const damaged of [
        '{not json',
        '',
        '{"userId":"u-owner"}',
        '[]',
        'null',
        '\u0000\u0000'
      ]) {
        writeFileSync(ownerFile(), damaged)
        const result = await signInAs(OWNER, 'owner')
        expect(result.status).toBe(403)
        expect(result.body.code).toBe('owner_unreadable')
        expect(result.cookie).toBeNull()
        expect(readFileSync(ownerFile(), 'utf8')).toBe(damaged)
      }
      // A directory where the file should be cannot be read either.
      rmSync(ownerFile())
      mkdirSync(ownerFile())
      expect((await signInAs(OWNER, 'owner')).body.code).toBe('owner_unreadable')
      expect(logged).toEqual([])
      expect(minted).toEqual([])
    })

    it('claims only for a request made on this computer itself', async () => {
      const refused: Record<string, string>[] = [
        { 'X-Forwarded-For': '100.64.0.9' },
        { 'X-Forwarded-Host': 'pc.tail1.ts.net' },
        { Forwarded: 'for=100.64.0.9' },
        { Via: '1.1 proxy' },
        { 'Tailscale-User-Login': 'someone@example.test' },
        { 'X-Real-IP': '100.64.0.9' }
      ]
      for (const headers of refused) {
        const result = await signInAs(OWNER, 'owner', headers)
        expect(result.status).toBe(403)
        expect(result.body.code).toBe('not_local')
        expect(result.cookie).toBeNull()
        expect(existsSync(ownerFile())).toBe(false)
      }
      // A tailnet name (even one of the list, even with a matching Origin), another site, another port and a missing Origin never reach the claim.
      const named = await signInAs(OWNER, 'owner', {
        Host: 'pc.ts.net:1',
        Origin: 'http://pc.ts.net:1'
      })
      expect(named.status).toBe(403)
      expect(named.body.code).toBe('not_local')
      expect((await signInAs(OWNER, 'owner', { Origin: 'https://evil.example' })).status).toBe(403)
      expect((await signInAs(OWNER, 'owner', { Origin: 'http://localhost:9' })).status).toBe(403)
      expect((await signInAs(OWNER, 'owner', { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403)
      expect(existsSync(ownerFile())).toBe(false)
      expect(logged).toEqual([])
      // Then the same account on the computer itself still claims it.
      expect((await signInAs(OWNER, 'owner')).status).toBe(200)
      expect(recorded()).toMatchObject({ userId: OWNER.id })
    })

    it('does not claim on a wrong password, a CRM outage or a CRM that rejects the sign-in half way', async () => {
      expect(
        (
          await post('/orca-crm/sign-in', {
            username: 'owner',
            password: 'nope',
            bindHash: BIND_HASH
          })
        ).status
      ).toBe(401)
      crm.state.rejectAll = true
      expect((await signInAs(OWNER, 'owner')).status).not.toBe(200)
      crm.state.rejectAll = false
      crm.state.down = true
      expect((await signInAs(OWNER, 'owner')).status).toBe(503)
      crm.state.down = false
      expect(existsSync(ownerFile())).toBe(false)
      expect(logged).toEqual([])
      expect((await signInAs(OWNER, 'owner')).status).toBe(200)
    })

    it('writes one log line when a computer is claimed, without a password, cookie, e-mail or name', async () => {
      const result = await signInAs(OWNER, 'owner')
      expect(logged).toHaveLength(1)
      expect(logged[0]).toMatch(/^\[local-entry\] this computer is claimed/)
      for (const secret of [
        OWNER.password,
        OWNER.name,
        OWNER.id,
        'owner',
        result.cookie as string,
        BIND,
        BIND_HASH
      ]) {
        expect(logged[0]).not.toContain(secret.includes('=') ? secret.split('=')[1] : secret)
      }
      expect(logged[0]).not.toContain('@')
      await signInAs(OWNER, 'owner')
      await signInAs(OTHER, 'other')
      expect(logged).toHaveLength(1)
    })

    it('makes the next local sign-in the owner after the owner record is forgotten', async () => {
      expect((await signInAs(OWNER, 'owner')).status).toBe(200)
      rmSync(ownerFile())
      expect((await signInAs(OTHER, 'other')).status).toBe(200)
      expect(recorded()).toMatchObject({ userId: OTHER.id })
      expect(logged).toHaveLength(2)
    })

    it('the owner command reports and repairs: damaged is not "none", forget empties it, and it never overwrites', async () => {
      const script = fileURLToPath(
        new URL(
          '../../../../../../../config/scripts/local-entry/local-entry-owner.mjs',
          import.meta.url
        )
      )
      const { spawnSync } = await import('node:child_process')
      const run = (...args: string[]) =>
        spawnSync(process.execPath, [script, ...args, '--profile', dir], { encoding: 'utf8' })
      expect(run('status').stdout).toContain('No owner is recorded')
      await signInAs(OWNER, 'owner')
      const before = readFileSync(ownerFile(), 'utf8')
      expect(run('status').stdout).toContain('Owner: Test Owner')
      expect(run('confirm', '--pick', '1').status).toBe(1)
      expect(readFileSync(ownerFile(), 'utf8')).toBe(before)
      writeFileSync(ownerFile(), '{broken')
      expect(run('status').stdout).toContain('damaged')
      expect(run('confirm', '--pick', '1').status).toBe(1)
      expect(readFileSync(ownerFile(), 'utf8')).toBe('{broken')
      expect(run('forget').status).toBe(0)
      expect(existsSync(ownerFile())).toBe(false)
      expect(run('status').stdout).toContain('No owner is recorded')
      expect((await signInAs(OTHER, 'other')).status).toBe(200)
      expect(recorded()).toMatchObject({ userId: OTHER.id })
    })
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

  it('holds the owner’s sign-in for server-side callers, and uses one kept across a restart only after a browser shows it', async () => {
    confirmOwner()
    expect(entry.ownerCrmState()).toEqual({ credential: null, waiting: false })
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    const held = entry.ownerCrmState()
    expect(held.credential).toMatchObject({ crmUrl, displayName: OWNER.name })
    expect(held.credential?.cookie).toMatch(/^crm_token=t-u-owner-/)

    await new Promise<void>((resolve) => entryServer.close(() => resolve()))
    entry = build()
    entryServer = await serve(entry, port)
    port = (entryServer.address() as AddressInfo).port
    // Restored from the sealed file, not yet shown by anyone since the start: kept, but not used.
    expect(entry.ownerCrmState()).toEqual({ credential: null, waiting: true })
    // A page that shows the sign-in's cookie again makes it the one in use.
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(200)
    expect(entry.ownerCrmState().credential?.id).toBe(held.credential?.id)
    expect(entry.ownerCrmState().waiting).toBe(false)
  })

  it('asks for the one sign-in at once when a restart left a sign-in with no credential, and ends it', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    await new Promise<void>((resolve) => entryServer.close(() => resolve()))
    entry = build(false)
    entryServer = await serve(entry, port)
    port = (entryServer.address() as AddressInfo).port
    const profile = await new Promise<{ status: number; setCookie: string[] }>((resolve) =>
      httpRequest(
        {
          host: '127.0.0.1',
          port,
          path: '/orca-auth/profile',
          headers: {
            Host: `localhost:${port}`,
            Cookie: signIn.cookie as string,
            'x-orca-entry-bind': BIND
          }
        },
        (res) => {
          res.resume()
          res.on('end', () =>
            resolve({ status: res.statusCode ?? 0, setCookie: res.headers['set-cookie'] ?? [] })
          )
        }
      ).end()
    )
    expect(profile.status).toBe(401)
    expect(profile.setCookie[0]).toMatch(/Max-Age=0/)
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(401)
  })

  it('does not count the time this server was not running as time the CRM could not be reached', async () => {
    confirmOwner()
    await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    await new Promise<void>((resolve) => entryServer.close(() => resolve()))
    // The server is off for five minutes (the grace time is one); when it starts again the CRM cannot be reached for a while
    // (the network is not up yet).
    writeFileSync(
      join(dir, 'crm-entry.json'),
      JSON.stringify({
        crmUrl,
        strictHosts: true,
        hosts: ['pc.ts.net:1'],
        graceMinutes: 1,
        claimOrganizations: [OWNER.org]
      })
    )
    clock += 5 * 60_000
    entry = build()
    entryServer = await serve(entry, port)
    port = (entryServer.address() as AddressInfo).port
    crm.state.down = true
    await entry.checkSessions()
    clock += 30_000
    await entry.checkSessions()
    // Still held (kept from before the start, waiting for a browser to show it).
    expect(entry.ownerCrmState()).toEqual({ credential: null, waiting: true })
    // Past the grace time of unreachable CRM since the start, it ends as before.
    clock += 60_000
    await entry.checkSessions()
    expect(entry.ownerCrmState()).toEqual({ credential: null, waiting: false })
  })

  it('clears the cookies of an older Notes-only sign-in when it signs out', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    const out = await new Promise<string[]>((resolve) => {
      const req = httpRequest(
        {
          host: '127.0.0.1',
          port,
          path: '/orca-crm/sign-out',
          method: 'POST',
          headers: {
            Host: `localhost:${port}`,
            Origin: `http://localhost:${port}`,
            'Sec-Fetch-Site': 'same-origin',
            'Content-Type': 'application/json',
            'Content-Length': 2,
            Cookie: signIn.cookie as string,
            'x-orca-entry-bind': BIND
          }
        },
        (res) => {
          res.resume()
          res.on('end', () => resolve(res.headers['set-cookie'] ?? []))
        }
      )
      req.end('{}')
    })
    expect(out.some((c) => /^orca_notes_session=;.*Max-Age=0/.test(c))).toBe(true)
    expect(out.some((c) => /^orca_notes_csrf=;.*Max-Age=0/.test(c))).toBe(true)
  })

  it('offers nothing after a restart on a host that cannot keep the credential, and does not say to wait', async () => {
    confirmOwner()
    await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    await new Promise<void>((resolve) => entryServer.close(() => resolve()))
    entry = build(false)
    entryServer = await serve(entry, port)
    port = (entryServer.address() as AddressInfo).port
    expect(entry.ownerCrmState()).toEqual({ credential: null, waiting: false })
  })

  it('hands the subscription service’s address, as the settings file names it, to the credential (https, or this computer for a test; else none)', async () => {
    confirmOwner()
    await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    expect(entry.ownerCrmState().credential?.serviceUrl).toBeNull()
    const write = (value: unknown) =>
      writeFileSync(
        join(dir, 'crm-entry.json'),
        JSON.stringify({
          crmUrl,
          strictHosts: true,
          hosts: ['pc.ts.net:1'],
          subscriptionServiceUrl: value
        })
      )
    write('https://service.example.test/some/path')
    expect(entry.ownerCrmState().credential?.serviceUrl).toBe('https://service.example.test')
    // the address the owner will set on the real computer: kept exactly, port included, with or without a trailing slash
    for (const real of [
      'https://subscriptions.scyramp.com:8443',
      'https://subscriptions.scyramp.com:8443/'
    ]) {
      write(real)
      expect(entry.ownerCrmState().credential?.serviceUrl).toBe(
        'https://subscriptions.scyramp.com:8443'
      )
    }
    write('http://127.0.0.1:19643')
    expect(entry.ownerCrmState().credential?.serviceUrl).toBe('http://127.0.0.1:19643')
    for (const bad of ['http://service.example.test', 'ftp://127.0.0.1', 'not a url', 42, '']) {
      write(bad)
      expect(entry.ownerCrmState().credential?.serviceUrl).toBeNull()
    }
  })

  it('never offers the sign-in of another account, an expired one or one of a changed owner', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    expect(entry.ownerCrmState().credential).not.toBeNull()
    clock += 11 * 60_000
    expect(entry.ownerCrmState().credential).toBeNull()
    clock -= 11 * 60_000
    rmSync(join(dir, 'local-entry', 'owner.json'))
    expect(entry.ownerCrmState().credential).toBeNull()
    expect(signIn.status).toBe(200)
  })

  it('tells a listener, once, with the credential that ended, when a sign-in ends', async () => {
    confirmOwner()
    const ended: { id: string; cookie: string; crmUrl: string }[] = []
    entry.onSessionEnded((credential) => ended.push(credential))
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    const held = entry.ownerCrmState().credential
    await post('/orca-crm/sign-out', {}, withEntry(signIn))
    expect(ended).toHaveLength(1)
    expect(ended[0]).toMatchObject({ id: held?.id, cookie: held?.cookie, crmUrl })
    expect(entry.ownerCrmState().credential).toBeNull()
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
