import { rmSync, writeFileSync } from 'node:fs'
import { Socket } from 'node:net'
import { IncomingMessage, request as httpRequest } from 'node:http'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createLocalEntry } from './local-entry'

import { BIND, BIND_HASH, OWNER, installEntryFixture, entryPort } from './local-entry.test-support'
describe('local entry sessions', () => {
  const fixture = installEntryFixture()
  const { build, serve, post, withEntry, confirmOwner } = fixture
  it('does not let half-sent bodies fill the server', async () => {
    await new Promise<void>((resolve) => fixture.entryServer.close(() => resolve()))
    fixture.entry = createLocalEntry({
      profile: fixture.dir,
      runtime: () => fixture.runtime,
      now: () => fixture.clock,
      bodyLimits: { timeoutMs: 300, maxConcurrent: 3 }
    })
    confirmOwner()
    fixture.entryServer = await serve(fixture.entry)
    fixture.port = entryPort(fixture.entryServer)
    let reading = 0
    fixture.entryServer.on('request', (req) => {
      const onData = (event: string) => {
        if (event === 'readable') {
          req.removeListener('newListener', onData)
          reading += 1
        }
      }
      req.on('newListener', onData)
    })
    const halves = Array.from({ length: 3 }, () => {
      const req = httpRequest({
        host: '127.0.0.1',
        port: fixture.port,
        path: '/orca-crm/sign-in',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Host: `localhost:${fixture.port}`,
          Origin: `http://localhost:${fixture.port}`,
          'Content-Length': 500
        }
      })
      req.on('error', () => {})
      req.write('{"user')
      return req
    })
    await vi.waitFor(() => expect(reading).toBe(3), { interval: 5 })
    const fourth = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: 'wrong',
      bindHash: BIND_HASH
    })
    expect(fourth.status).toBe(429)
    expect(fourth.body.code).toBe('busy')
    await vi.waitFor(() => expect(halves.every((req) => req.destroyed)).toBe(true))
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
    expect(fixture.crm.state.logins).toBe(5)
  })

  it('keeps a sign-in across a restart and removes the devices when the CRM stops standing behind it', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    await post('/orca-connect', {}, withEntry(signIn))
    await new Promise<void>((resolve) => fixture.entryServer.close(() => resolve()))
    fixture.entry = build()
    fixture.entryServer = await serve(fixture.entry, fixture.port)
    fixture.port = entryPort(fixture.entryServer)
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(200)
    fixture.crm.state.rejectAll = true
    await fixture.entry.checkSessions()
    expect(fixture.revoked.sort()).toEqual(['dev-1', 'dev-2'])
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
    await new Promise<void>((resolve) => fixture.entryServer.close(() => resolve()))
    fixture.entry = build(false)
    fixture.entryServer = await serve(fixture.entry, fixture.port)
    fixture.port = entryPort(fixture.entryServer)
    fixture.crm.state.rejectAll = true
    await fixture.entry.checkSessions()
    expect(fixture.revoked).toEqual([])
    fixture.clock += 11 * 60_000
    await fixture.entry.checkSessions()
    expect(fixture.revoked).toEqual(['dev-1'])
  })

  it('keeps devices while the CRM is down for a while, then removes them, and mints no new one', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    await post('/orca-connect', {}, withEntry(signIn))
    fixture.crm.state.down = true
    fixture.clock += 5 * 60_000
    await fixture.entry.checkSessions()
    expect(fixture.revoked).toEqual([])
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(503)
    fixture.clock += 6 * 60_000
    await fixture.entry.checkSessions()
    expect(fixture.revoked).toEqual(['dev-1'])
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
            port: fixture.port,
            path: '/orca-auth/profile',
            headers: {
              Host: `localhost:${fixture.port}`,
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
    if (!signIn.cookie) {
      throw new Error('Missing sign-in cookie')
    }
    const cookieOnly = await get(signIn.cookie)
    expect(cookieOnly.status).toBe(401)
    expect(cookieOnly.text).not.toContain('Test Owner')
    const shown = await get(signIn.cookie, BIND)
    expect(shown.status).toBe(200)
    const profile: Record<string, string> = JSON.parse(shown.text)
    expect(profile.displayName).toBe('Test Owner')
    expect(profile.initials).toBe('TO')
    expect(shown.text).not.toMatch(/crm_token|t-u-owner/)
    const bare = new IncomingMessage(new Socket())
    bare.headers = { host: `localhost:${fixture.port}`, cookie: signIn.cookie }
    expect(await fixture.entry.crmToken(bare)).toBeNull()
    const fake = new IncomingMessage(new Socket())
    fake.headers = {
      host: `localhost:${fixture.port}`,
      cookie: signIn.cookie,
      'x-orca-entry-bind': BIND
    }
    expect(await fixture.entry.crmToken(fake)).toMatch(/^t-u-owner-/)
    expect((await post('/orca-crm/sign-out', {}, { Cookie: signIn.cookie })).status).toBe(401)
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(200)
    const foreign = new IncomingMessage(new Socket())
    foreign.headers = {
      host: 'attacker.example',
      cookie: signIn.cookie,
      'x-orca-entry-bind': BIND
    }
    expect(await fixture.entry.crmToken(foreign)).toBeNull()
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
    expect(fixture.revoked).toEqual(['dev-1'])
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(401)
  })

  it('holds the owner’s sign-in for server-side callers, and uses one kept across a restart only after a browser shows it', async () => {
    confirmOwner()
    expect(await fixture.entry.ownerCrmState()).toEqual({ credential: null, waiting: false })
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    const held = await fixture.entry.ownerCrmState()
    expect(held.credential).toMatchObject({ crmUrl: fixture.crmUrl, displayName: OWNER.name })
    expect(held.credential?.cookie).toMatch(/^crm_token=t-u-owner-/)

    await new Promise<void>((resolve) => fixture.entryServer.close(() => resolve()))
    fixture.entry = build()
    fixture.entryServer = await serve(fixture.entry, fixture.port)
    fixture.port = entryPort(fixture.entryServer)
    // Restored from the sealed file, not yet shown by anyone since the start: kept, but not used.
    expect(await fixture.entry.ownerCrmState()).toEqual({ credential: null, waiting: true })
    // A page that shows the sign-in's cookie again makes it the one in use.
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(200)
    expect((await fixture.entry.ownerCrmState()).credential?.id).toBe(held.credential?.id)
    expect((await fixture.entry.ownerCrmState()).waiting).toBe(false)
  })

  it('asks for the one sign-in at once when a restart left a sign-in with no credential, and ends it', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    await new Promise<void>((resolve) => fixture.entryServer.close(() => resolve()))
    fixture.entry = build(false)
    fixture.entryServer = await serve(fixture.entry, fixture.port)
    fixture.port = entryPort(fixture.entryServer)
    const cookie = signIn.cookie
    if (!cookie) {
      throw new Error('Missing sign-in cookie')
    }
    const profile = await new Promise<{ status: number; setCookie: string[] }>((resolve) =>
      httpRequest(
        {
          host: '127.0.0.1',
          port: fixture.port,
          path: '/orca-auth/profile',
          headers: {
            Host: `localhost:${fixture.port}`,
            Cookie: cookie,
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
    await new Promise<void>((resolve) => fixture.entryServer.close(() => resolve()))
    // The server is off for five minutes (the grace time is one); when it starts again the CRM cannot be reached for a while
    // (the network is not up yet).
    writeFileSync(
      join(fixture.dir, 'crm-entry.json'),
      JSON.stringify({
        crmUrl: fixture.crmUrl,
        strictHosts: true,
        hosts: ['pc.ts.net:1'],
        graceMinutes: 1,
        claimOrganizations: [OWNER.org]
      })
    )
    fixture.clock += 5 * 60_000
    fixture.entry = build()
    fixture.entryServer = await serve(fixture.entry, fixture.port)
    fixture.port = entryPort(fixture.entryServer)
    fixture.crm.state.down = true
    await fixture.entry.checkSessions()
    fixture.clock += 30_000
    await fixture.entry.checkSessions()
    // Still held (kept from before the start, waiting for a browser to show it).
    expect(await fixture.entry.ownerCrmState()).toEqual({ credential: null, waiting: true })
    // Past the grace time of unreachable CRM since the start it is held: kept, and still not used.
    fixture.clock += 60_000
    await fixture.entry.checkSessions()
    expect(await fixture.entry.ownerCrmState()).toEqual({ credential: null, waiting: true })
    // The CRM is back and says yes: it is used again.
    fixture.crm.state.down = false
    await fixture.entry.checkSessions()
    expect((await fixture.entry.ownerCrmState()).credential).not.toBeNull()
  })

  it('clears the cookies of an older Notes-only sign-in when it signs out', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    const cookie = signIn.cookie
    if (!cookie) {
      throw new Error('Missing sign-in cookie')
    }
    const out = await new Promise<string[]>((resolve) => {
      const req = httpRequest(
        {
          host: '127.0.0.1',
          port: fixture.port,
          path: '/orca-crm/sign-out',
          method: 'POST',
          headers: {
            Host: `localhost:${fixture.port}`,
            Origin: `http://localhost:${fixture.port}`,
            'Sec-Fetch-Site': 'same-origin',
            'Content-Type': 'application/json',
            'Content-Length': 2,
            Cookie: cookie,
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
    await new Promise<void>((resolve) => fixture.entryServer.close(() => resolve()))
    fixture.entry = build(false)
    fixture.entryServer = await serve(fixture.entry, fixture.port)
    fixture.port = entryPort(fixture.entryServer)
    expect(await fixture.entry.ownerCrmState()).toEqual({ credential: null, waiting: false })
  })

  it('hands the subscription service’s address, as the settings file names it, to the credential (https, or this computer for a test; else none)', async () => {
    confirmOwner()
    await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    expect((await fixture.entry.ownerCrmState()).credential?.serviceUrl).toBeNull()
    const write = (value: unknown) =>
      writeFileSync(
        join(fixture.dir, 'crm-entry.json'),
        JSON.stringify({
          crmUrl: fixture.crmUrl,
          strictHosts: true,
          hosts: ['pc.ts.net:1'],
          subscriptionServiceUrl: value
        })
      )
    write('https://service.example.test/some/path')
    expect((await fixture.entry.ownerCrmState()).credential?.serviceUrl).toBe(
      'https://service.example.test'
    )
    // the address the owner will set on the real computer: kept exactly, port included, with or without a trailing slash
    for (const real of [
      'https://subscriptions.scyramp.com:8443',
      'https://subscriptions.scyramp.com:8443/'
    ]) {
      write(real)
      expect((await fixture.entry.ownerCrmState()).credential?.serviceUrl).toBe(
        'https://subscriptions.scyramp.com:8443'
      )
    }
    write('http://127.0.0.1:19643')
    expect((await fixture.entry.ownerCrmState()).credential?.serviceUrl).toBe(
      'http://127.0.0.1:19643'
    )
    for (const bad of ['http://service.example.test', 'ftp://127.0.0.1', 'not a url', 42, '']) {
      write(bad)
      expect((await fixture.entry.ownerCrmState()).credential?.serviceUrl).toBeNull()
    }
  })

  it('never offers the sign-in of another account, an expired one or one of a changed owner', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    expect((await fixture.entry.ownerCrmState()).credential).not.toBeNull()
    fixture.clock += 11 * 60_000
    expect((await fixture.entry.ownerCrmState()).credential).toBeNull()
    fixture.clock -= 11 * 60_000
    rmSync(join(fixture.dir, 'local-entry', 'owner.json'))
    expect((await fixture.entry.ownerCrmState()).credential).toBeNull()
    expect(signIn.status).toBe(200)
  })

  it('tells a listener, once, with the credential that ended, when a sign-in ends', async () => {
    confirmOwner()
    const ended: { id: string; cookie: string; crmUrl: string }[] = []
    fixture.entry.onSessionEnded((credential) => ended.push(credential))
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    const held = (await fixture.entry.ownerCrmState()).credential
    await post('/orca-crm/sign-out', {}, withEntry(signIn))
    expect(ended).toHaveLength(1)
    expect(ended[0]).toMatchObject({ id: held?.id, cookie: held?.cookie, crmUrl: fixture.crmUrl })
    expect((await fixture.entry.ownerCrmState()).credential).toBeNull()
  })

  it('ends the sign-in when the owner is changed or forgotten', async () => {
    confirmOwner()
    const signIn = await post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
    await post('/orca-connect', {}, withEntry(signIn))
    rmSync(join(fixture.dir, 'local-entry', 'owner.json'))
    expect((await post('/orca-connect', {}, withEntry(signIn))).status).toBe(403)
    expect(fixture.revoked).toEqual(['dev-1'])
  })
})
