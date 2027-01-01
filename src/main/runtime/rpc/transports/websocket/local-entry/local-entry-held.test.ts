// The CRM out of reach for longer than the grace time: a sign-in is held, not deleted, and only the CRM's yes brings it back.
import { readFileSync, writeFileSync } from 'node:fs'
import { IncomingMessage, ServerResponse, request as httpRequest } from 'node:http'
import { Socket } from 'node:net'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BIND,
  BIND_HASH,
  OTHER,
  OWNER,
  entryPort,
  installEntryFixture
} from './local-entry.test-support'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

describe('a sign-in while the CRM cannot be reached', () => {
  const fixture = installEntryFixture()
  const { build, serve, post, withEntry, confirmOwner } = fixture

  // The live computer's grace time (an hour), and a sign-in good for a week.
  beforeEach(() => {
    const file = join(fixture.dir, 'crm-entry.json')
    const settings: Record<string, unknown> = JSON.parse(readFileSync(file, 'utf8'))
    writeFileSync(file, JSON.stringify({ ...settings, graceMinutes: 60 }))
    fixture.crm.state.maxAgeSeconds = 7 * 24 * 3600
    confirmOwner()
  })

  const advance = (ms: number): void => {
    fixture.clock += ms
    vi.setSystemTime(fixture.clock)
  }
  const signIn = async (account = OWNER, name = 'owner') => {
    advance(1000)
    return post('/orca-crm/sign-in', {
      username: name,
      password: account.password,
      bindHash: BIND_HASH
    })
  }
  const restart = async (): Promise<void> => {
    await new Promise<void>((resolve) => fixture.entryServer.close(() => resolve()))
    fixture.entry = build()
    fixture.entryServer = await serve(fixture.entry, fixture.port)
    fixture.port = entryPort(fixture.entryServer)
  }
  /** Looks at every saved sign-in once a minute, as the server does. */
  const pass = async (ms: number, every = MINUTE): Promise<void> => {
    for (let gone = 0; gone < ms; gone += every) {
      advance(every)
      await fixture.entry.checkSessions()
    }
  }
  /** An outage long enough to hold: the CRM answers nothing useful for the grace time and more. */
  const outage = async (ms = 61 * MINUTE): Promise<void> => {
    fixture.crm.state.down = true
    await pass(ms, 10 * MINUTE)
  }
  const back = async (): Promise<void> => {
    fixture.crm.state.down = false
    await pass(MINUTE)
  }
  const saved = (): Record<string, unknown>[] => {
    const file: { sessions: Record<string, unknown>[] } = JSON.parse(
      readFileSync(join(fixture.dir, 'local-entry', 'sessions.json'), 'utf8')
    )
    return file.sessions
  }
  const state = async () => fixture.entry.ownerCrmState()
  const profile = (signedIn: { cookie: string | null }) =>
    new Promise<{ status: number; body: Record<string, unknown>; cleared: boolean }>(
      (resolve, reject) => {
        httpRequest(
          {
            host: '127.0.0.1',
            port: fixture.port,
            path: '/orca-auth/profile',
            headers: { ...withEntry(signedIn), Host: `localhost:${fixture.port}` }
          },
          (res) => {
            let raw = ''
            res.on('data', (chunk) => (raw += chunk))
            res.on('end', () =>
              resolve({
                status: res.statusCode ?? 0,
                body: JSON.parse(raw),
                cleared: res.headers['set-cookie'] !== undefined
              })
            )
          }
        )
          .on('error', reject)
          .end()
      }
    )
  const asRequest = (cookie: string | null, headers: Record<string, string> = {}) => {
    const request = new IncomingMessage(new Socket())
    request.headers = {
      host: `localhost:${fixture.port}`,
      ...(cookie ? { cookie } : {}),
      'x-orca-entry-bind': BIND,
      ...headers
    }
    return request
  }

  it('is held through three hours without the CRM and used again once the CRM confirms it', async () => {
    const signedIn = await signIn()
    await post('/orca-connect', {}, withEntry(signedIn))
    const ended = vi.fn()
    fixture.entry.onSessionEnded(ended)
    const before = saved()[0]!
    await outage(3 * HOUR)

    // Kept, with the same end: nothing was extended.
    expect(saved()).toHaveLength(1)
    expect(saved()[0]).toMatchObject({ held: true, expiresAt: before.expiresAt, deviceIds: [] })
    // And good for nothing: the page's device is gone, chats get no login, no screen gets the credential.
    expect(fixture.revoked).toEqual(['dev-1'])
    expect(ended).toHaveBeenCalledTimes(1)
    expect(await state()).toEqual({ credential: null, waiting: true })
    expect(await fixture.entry.crmSession(asRequest(signedIn.cookie))).toBeNull()
    expect(await fixture.entry.crmToken(asRequest(signedIn.cookie))).toBeNull()
    expect(await fixture.entry.crmSessionAlive(ended.mock.calls[0]![0].id)).toBe(false)
    // A page hears "the CRM cannot be reached", never "signed out": its cookie is left alone.
    expect(await profile(signedIn)).toMatchObject({
      status: 503,
      body: { code: 'crm_unavailable' },
      cleared: false
    })
    const connect = await post('/orca-connect', {}, withEntry(signedIn))
    expect(connect).toMatchObject({ status: 503, body: { code: 'crm_unavailable' } })
    expect(fixture.minted).toHaveLength(1)

    await back()
    expect((await state()).credential?.cookie).toContain('t-u-owner-1')
    expect(saved()[0]).toMatchObject({ held: false, expiresAt: before.expiresAt })
    expect((await profile(signedIn)).status).toBe(200)
    expect((await post('/orca-connect', {}, withEntry(signedIn))).status).toBe(200)
    expect(ended).toHaveBeenCalledTimes(1)
  })

  it('writes one line, with the time and the reason, each time a sign-in changes', async () => {
    const what = (): string[] =>
      fixture.changes.map((line) => line.replace(/^.*a saved sign-in /, ''))
    const signedIn = await signIn()
    await outage(3 * HOUR)
    await back()
    await post('/orca-crm/sign-out', {}, withEntry(signedIn))
    await signIn()
    fixture.crm.live.clear()
    await pass(MINUTE)
    fixture.crm.state.maxAgeSeconds = 60
    await signIn()
    await pass(2 * MINUTE)
    fixture.crm.state.maxAgeSeconds = 3600
    await signIn()
    confirmOwner(OTHER)
    await pass(MINUTE)
    expect(what()).toEqual([
      'is held: the CRM was not reached',
      'is usable again: the CRM confirmed it',
      'ended: signed out',
      'ended: refused by the CRM',
      'ended: ran out',
      'ended: another owner'
    ])
    for (const line of fixture.changes) {
      expect(line).toMatch(/^\[local-entry\] \d{4}-\d\d-\d\dT[\d:.]+Z a saved sign-in /)
      expect(line).not.toMatch(/t-u-|crm_token|Test Owner|u-owner|@/)
    }
  })

  it('goes on after a restart with no page, through ten slow minutes, without being held', async () => {
    await signIn()
    await restart()
    fixture.crm.state.down = true
    await pass(10 * MINUTE)
    expect(await state()).toEqual({ credential: null, waiting: true })
    expect(saved()[0]!.held).toBeUndefined()
    await back()
    expect((await state()).credential).not.toBeNull()
  })

  it('stays held across a restart, whatever a page shows, until the CRM says yes', async () => {
    const signedIn = await signIn()
    await outage()
    await restart()
    expect(await state()).toEqual({ credential: null, waiting: true })
    expect((await profile(signedIn)).status).toBe(503)
    expect(await fixture.entry.crmToken(asRequest(signedIn.cookie))).toBeNull()
    await pass(5 * MINUTE)
    expect(await state()).toEqual({ credential: null, waiting: true })
    await back()
    expect((await state()).credential).not.toBeNull()
  })

  it('comes back with no page open at all after a night without the CRM', async () => {
    await signIn()
    await restart()
    await outage(10 * HOUR)
    expect(await state()).toEqual({ credential: null, waiting: true })
    await back()
    expect((await state()).credential).not.toBeNull()
  })

  it('ends when the CRM, back again, refuses it', async () => {
    const signedIn = await signIn()
    await outage()
    fixture.crm.live.clear()
    await back()
    expect(saved()).toHaveLength(0)
    expect(await state()).toEqual({ credential: null, waiting: false })
    expect((await profile(signedIn)).status).toBe(401)
  })

  it('ends at a sign-out while held, before or after a restart, and nothing starts', async () => {
    for (const restarted of [false, true]) {
      fixture.crm.state.down = false
      const signedIn = await signIn()
      await outage()
      if (restarted) {
        await restart()
      }
      expect((await post('/orca-crm/sign-out', {}, withEntry(signedIn))).status).toBe(200)
      expect(saved()).toHaveLength(0)
      await restart()
      await back()
      expect(await state()).toEqual({ credential: null, waiting: false })
    }
  })

  it('runs out while held at the time it would have run out anyway', async () => {
    fixture.crm.state.maxAgeSeconds = 2 * 3600
    const signedIn = await signIn()
    await outage()
    expect(saved()).toHaveLength(1)
    await pass(HOUR, 10 * MINUTE)
    expect(saved()).toHaveLength(0)
    await back()
    expect(await state()).toEqual({ credential: null, waiting: false })
    expect((await profile(signedIn)).status).toBe(401)
  })

  it('never comes back as another person, and another person cannot take it', async () => {
    await signIn()
    await outage()
    fixture.crm.state.down = false
    // Someone else signs in on this computer's page: refused, and the owner's held sign-in is untouched.
    const other = await signIn(OTHER, 'other')
    expect(other.status).toBe(403)
    expect(saved()).toHaveLength(1)
    // The CRM now names another person for the held credential.
    for (const token of fixture.crm.live.keys()) {
      fixture.crm.live.set(token, OTHER)
    }
    await pass(MINUTE)
    expect(saved()).toHaveLength(0)
    expect(await state()).toEqual({ credential: null, waiting: false })
  })

  it('ends a held sign-in when the computer changes hands', async () => {
    await signIn()
    await outage()
    confirmOwner(OTHER)
    await pass(MINUTE)
    expect(saved()).toHaveLength(0)
  })

  it('is not lost when its browser tries to sign in again while the CRM is away', async () => {
    const signedIn = await signIn()
    await outage()
    const again = await post(
      '/orca-crm/sign-in',
      { username: 'owner', password: OWNER.password, bindHash: BIND_HASH },
      { Cookie: signedIn.cookie ?? '' }
    )
    expect(again.status).toBe(503)
    expect(saved()).toHaveLength(1)
    fixture.crm.state.down = false
    const worked = await post(
      '/orca-crm/sign-in',
      { username: 'owner', password: OWNER.password, bindHash: BIND_HASH },
      { Cookie: signedIn.cookie ?? '' }
    )
    expect(worked.status).toBe(200)
    // The new one takes its place.
    expect(saved()).toHaveLength(1)
    expect(saved()[0]!.held).toBeUndefined()
  })

  it('asks the CRM once a minute for all held sign-ins together, and about each again once it answers', async () => {
    await signIn()
    await signIn()
    await signIn()
    await outage()
    let calls = fixture.crm.state.calls
    await pass(10 * MINUTE)
    // One try a look: no more than one sign-in is checked today each minute.
    expect(fixture.crm.state.calls - calls).toBe(10)
    calls = fixture.crm.state.calls
    await back()
    // Two questions each, as for any sign-in.
    expect(fixture.crm.state.calls - calls).toBe(6)
    expect(saved().map((row) => row.held)).toEqual([false, false, false])
  })

  it('answers a screen’s call with "the CRM cannot be reached" and leaves page loads and other requests alone', async () => {
    const signedIn = await signIn()
    const answered = async (cookie: string | null, isScreen = true, dest?: string) => {
      const request = asRequest(cookie, dest ? { 'sec-fetch-dest': dest } : {})
      const response = new ServerResponse(request)
      const head = vi.spyOn(response, 'writeHead')
      vi.spyOn(response, 'end').mockImplementation(() => response)
      const taken = await fixture.entry.answersHeld(request, response, async () => isScreen)
      return taken ? head.mock.calls[0]?.[0] : null
    }
    expect(await answered(signedIn.cookie)).toBeNull()
    await outage()
    expect(await answered(signedIn.cookie)).toBe(503)
    expect(await answered(signedIn.cookie, true, 'document')).toBeNull()
    expect(await answered(signedIn.cookie, false)).toBeNull()
    expect(await answered(null)).toBeNull()
  })

  it('loses no sign-in when the older version saved the file in between', async () => {
    const signedIn = await signIn()
    await outage()
    // What the older version's save keeps: every field it knows, and not the two marks it does not.
    const file = join(fixture.dir, 'local-entry', 'sessions.json')
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        sessions: saved().map(({ held: _held, restartUse: _restartUse, ...row }) => row)
      })
    )
    fixture.crm.state.down = false
    await restart()
    await pass(MINUTE)
    // Forward again: kept, waiting for its browser once (as on the first start after installing).
    expect(await state()).toEqual({ credential: null, waiting: true })
    expect((await post('/orca-connect', {}, withEntry(signedIn))).status).toBe(200)
    expect((await state()).credential).not.toBeNull()
    // The visit marks the sign-in in a write no request waits for: let it land before the folder is removed.
    await vi.waitFor(() => expect(saved()[0]!.restartUse).toBe(true))
  })
})
