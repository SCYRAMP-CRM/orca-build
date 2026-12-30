import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { hostAllowed, parseHostHeader, upgradeAllowed } from './local-entry-hosts'
import { createLocalEntry } from './local-entry'
import { SignInLimiter } from './local-entry-limiter'
import { OwnerStore } from './local-entry-store'

import {
  type Account,
  BIND,
  BIND_HASH,
  OWNER,
  OTHER,
  installEntryFixture,
  entryPort
} from './local-entry.test-support'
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
  const fixture = installEntryFixture()
  const { build, serve, post, withEntry, confirmOwner } = fixture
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
    expect(fixture.minted[0]).toBe(`ws://localhost:${fixture.port}|Browser (Test Owner)`)
  })

  it("names the cookie by port and needs the page's own bind value, so a copied cookie cannot make a device", async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    expect(signIn.cookie?.startsWith(`orca_le_${fixture.port}=`)).toBe(true)
    const cookieOnly = await post('/orca-connect', {}, { Cookie: signIn.cookie as string })
    expect(cookieOnly.status).toBe(401)
    const wrong = await post(
      '/orca-connect',
      {},
      { Cookie: signIn.cookie as string, 'x-orca-entry-bind': 'x'.repeat(43) }
    )
    expect(wrong.status).toBe(401)
    const otherPort = (signIn.cookie as string).replace(`orca_le_${fixture.port}`, 'orca_le_1')
    expect(
      (await post('/orca-connect', {}, { Cookie: otherPort, 'x-orca-entry-bind': BIND })).status
    ).toBe(401)
    expect(fixture.minted).toEqual([])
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
          port: fixture.port,
          path: '/anything',
          method: 'GET',
          headers: { Host: `localhost:${fixture.port}` }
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
    expect(fixture.minted).toEqual([])
  })

  describe('the first local sign-in claims a computer without an owner', () => {
    const ownerFile = (): string => join(fixture.dir, 'local-entry', 'owner.json')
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
      expect(fixture.minted).toHaveLength(1)
      const profile = await new Promise<number>((resolve) =>
        httpRequest(
          {
            host: '127.0.0.1',
            port: fixture.port,
            path: '/orca-auth/profile',
            headers: { Host: `localhost:${fixture.port}`, ...withEntry(first) }
          },
          (res) => (res.resume(), resolve(res.statusCode ?? 0))
        ).end()
      )
      expect(profile).toBe(200)
      expect(
        readdirSync(join(fixture.dir, 'local-entry')).filter((name) => name.includes('.claim'))
      ).toEqual([])
    })

    it('lets the same account sign out and in again, and keeps the owner across a restart', async () => {
      const first = await signInAs(OWNER, 'owner')
      await post('/orca-crm/sign-out', {}, withEntry(first))
      const again = await signInAs(OWNER, 'owner')
      expect(again.status).toBe(200)
      expect(fixture.logged).toHaveLength(1)
      await new Promise<void>((resolve) => fixture.entryServer.close(() => resolve()))
      fixture.entry = build()
      fixture.entryServer = await serve(fixture.entry, fixture.port)
      expect((await signInAs(OWNER, 'owner')).status).toBe(200)
      expect((await signInAs(OTHER, 'other')).status).toBe(403)
      expect(recorded()).toMatchObject({ userId: OWNER.id })
      expect(fixture.logged).toHaveLength(1)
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
      expect(fixture.logged).toEqual([])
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
        rmSync(join(fixture.dir, 'local-entry'), { recursive: true, force: true })
        fixture.logged.length = 0
        const results = await Promise.all([signInAs(OWNER, 'owner'), signInAs(OTHER, 'other')])
        const winners = results.filter((result) => result.status === 200)
        const losers = results.filter((result) => result.status === 403)
        expect(winners).toHaveLength(1)
        expect(losers).toHaveLength(1)
        expect(losers[0].body.code).toBe('not_owner')
        expect(losers[0].cookie).toBeNull()
        const winner = results[0].status === 200 ? OWNER : OTHER
        expect(recorded()).toMatchObject({ userId: winner.id })
        expect(fixture.logged).toHaveLength(1)
      }
    })

    it('writes the owner record create-only: of many callers one claims, the rest see it, and the file is never partial', async () => {
      const store = new OwnerStore(fixture.dir)
      const results = await Promise.all(
        Array.from({ length: 12 }, (_, index) =>
          new OwnerStore(fixture.dir).claim(
            { userId: `u-${index}`, organizationId: 'o', displayName: `n-${index}` },
            index
          )
        )
      )
      expect(results.filter((result) => result === 'claimed')).toHaveLength(1)
      expect(results.filter((result) => result === 'exists')).toHaveLength(11)
      expect((await store.state()).kind).toBe('owner')
      expect(readdirSync(join(fixture.dir, 'local-entry')).sort()).toEqual(['owner.json'])
    })

    it('treats an unreadable or damaged owner record as a refusal, never as "no owner"', async () => {
      mkdirSync(join(fixture.dir, 'local-entry'), { recursive: true })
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
      expect(fixture.logged).toEqual([])
      expect(fixture.minted).toEqual([])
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
      expect(fixture.logged).toEqual([])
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
      fixture.crm.state.rejectAll = true
      expect((await signInAs(OWNER, 'owner')).status).not.toBe(200)
      fixture.crm.state.rejectAll = false
      fixture.crm.state.down = true
      expect((await signInAs(OWNER, 'owner')).status).toBe(503)
      fixture.crm.state.down = false
      expect(existsSync(ownerFile())).toBe(false)
      expect(fixture.logged).toEqual([])
      expect((await signInAs(OWNER, 'owner')).status).toBe(200)
    })

    it('writes one log line when a computer is claimed, without a password, cookie, e-mail or name', async () => {
      const result = await signInAs(OWNER, 'owner')
      expect(fixture.logged).toHaveLength(1)
      expect(fixture.logged[0]).toMatch(/^\[local-entry\] this computer is claimed/)
      for (const secret of [
        OWNER.password,
        OWNER.name,
        OWNER.id,
        'owner',
        result.cookie as string,
        BIND,
        BIND_HASH
      ]) {
        expect(fixture.logged[0]).not.toContain(
          secret.includes('=') ? secret.split('=')[1] : secret
        )
      }
      expect(fixture.logged[0]).not.toContain('@')
      await signInAs(OWNER, 'owner')
      await signInAs(OTHER, 'other')
      expect(fixture.logged).toHaveLength(1)
    })

    it('makes the next local sign-in the owner after the owner record is forgotten', async () => {
      expect((await signInAs(OWNER, 'owner')).status).toBe(200)
      rmSync(ownerFile())
      expect((await signInAs(OTHER, 'other')).status).toBe(200)
      expect(recorded()).toMatchObject({ userId: OTHER.id })
      expect(fixture.logged).toHaveLength(2)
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
        spawnSync(process.execPath, [script, ...args, '--profile', fixture.dir], {
          encoding: 'utf8'
        })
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
      (
        await hit({
          Host: `attacker.example:${fixture.port}`,
          Origin: `http://attacker.example:${fixture.port}`
        })
      ).status
    ).toBe(421)
    expect(fixture.crm.state.logins).toBe(0)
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
    expect(fixture.crm.state.logins).toBe(5)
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
      join(fixture.dir, 'crm-entry.json'),
      JSON.stringify({
        crmUrl: `http://127.0.0.1:${entryPort(slow)}`,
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
      join(fixture.dir, 'crm-entry.json'),
      JSON.stringify({ crmUrl: fixture.crmUrl, strictHosts: true, hosts: [], graceMinutes: 5 })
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
    await new Promise<void>((resolve) => fixture.entryServer.close(() => resolve()))
    const limiter = new SignInLimiter(undefined, () => fixture.clock, undefined, 20)
    fixture.entry = createLocalEntry({
      profile: fixture.dir,
      runtime: () => fixture.runtime,
      now: () => fixture.clock,
      limiter
    })
    confirmOwner()
    fixture.entryServer = await serve(fixture.entry)
    fixture.port = entryPort(fixture.entryServer)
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
    const before = fixture.crm.state.logins
    const guesses = await Promise.all(
      Array.from({ length: 60 }, () =>
        post('/orca-crm/sign-in', { username: 'some-new-name', password: 'x', bindHash: BIND_HASH })
      )
    )
    expect(guesses.every((g) => g.status === 429)).toBe(true)
    expect(fixture.crm.state.logins - before).toBe(0)
    const ownerGuesses = await Promise.all(
      Array.from({ length: 60 }, () =>
        post('/orca-crm/sign-in', { username: 'owner', password: 'wrong', bindHash: BIND_HASH })
      )
    )
    expect(ownerGuesses.filter((g) => g.status === 401).length).toBeLessThanOrEqual(5)
    expect(fixture.crm.state.logins - before).toBeLessThanOrEqual(6)
  })
})
