// Giving a setup to a person, one person at a time, over HTTP with the records' own structure. Skipped without the throwaway Postgres.
// Made-up data only.
import { readdirSync, readFileSync } from 'node:fs'
import type { Server } from 'node:http'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createGuestSessions } from '../../../../../accounts-projects/guest-sessions'
import {
  PG_LOG,
  dropDatabase,
  encryptPassword,
  formFor,
  newRig,
  originalDatabase,
  pgAvailable,
  psql
} from '../../../../../accounts-tabs/pg-test-rig'
import { call, guestClient, startHost, type FakeEntry } from './accounts-screen-rig'

const KEY = randomBytes(32)
const SECRET = 'MADEUP-gift-secret-77aa31'
const FRONT_SECRET = 'MADEUP-frontend-secret-1e0b9c'

describe.skipIf(!pgAvailable)('giving a setup to a person', () => {
  const db = pgAvailable ? originalDatabase() : { name: '' }
  const rig = pgAvailable ? newRig() : (null as never)
  const fake: FakeEntry = {
    ownerSignedIn: true,
    bound: true,
    giftsOn: true,
    crmPeople: {
      ann: ['ann-pass-1', 'u-ann', 'Ann Made-Up'],
      bob: ['bob-pass-1', 'u-bob', 'Bob Made-Up'],
      owner: ['owner-pass-1', 'person-1', 'The Owner', true]
    }
  }
  let clock = Date.now()
  let h: { server: Server; port: number }
  const logged: string[] = []
  const restores: (() => void)[] = []
  const owner = (m: string, p: string, b?: unknown) => call(h.port, m, `/orca-accounts${p}`, b)
  let shop = ''
  let backend = ''
  let frontend = ''
  let otherSet = ''

  /** Everything that defines the structure and who may do what: it must be the same at the end as at the start. */
  const hashRows = (): string =>
    psql(
      db.name,
      `select md5(string_agg(x, '|' order by x)) from (
         select 'c:' || table_schema || '.' || table_name || '.' || column_name as x from information_schema.columns where table_schema not in ('pg_catalog', 'information_schema')
         union all select 'p:' || tablename || '.' || policyname from pg_policies
         union all select 'g:' || table_name || '.' || grantee || '.' || privilege_type from information_schema.role_table_grants where table_schema = 'sad'
         union all select 's:' || schema_name from information_schema.schemata) s`
    ).trim()
  let before = ''

  beforeAll(async () => {
    for (const method of ['log', 'warn', 'error', 'info', 'debug'] as const) {
      const spy = vi
        .spyOn(console, method)
        .mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(' ')))
      restores.push(() => spy.mockRestore())
    }
    shop = psql(
      db.name,
      `insert into sad.account_codebase (owner_id, source, name) values ('person-1', 'app', 'Made Up Shop') returning id`
    )
      .trim()
      .split('\n')[0]
    const other = psql(
      db.name,
      `insert into sad.account_codebase (owner_id, source, name) values ('person-1', 'app', 'Other Project') returning id`
    )
      .trim()
      .split('\n')[0]
    backend = psql(
      db.name,
      `insert into sad.account_env_subset (owner_id, codebase_id, name, sort_order) values ('person-1', '${shop}', 'Backend', 1) returning id`
    )
      .trim()
      .split('\n')[0]
    frontend = psql(
      db.name,
      `insert into sad.account_env_subset (owner_id, codebase_id, name, sort_order) values ('person-1', '${shop}', 'Frontend', 2) returning id`
    )
      .trim()
      .split('\n')[0]
    otherSet = psql(
      db.name,
      `insert into sad.account_env_subset (owner_id, codebase_id, name, sort_order) values ('person-1', '${other}', 'Other', 1) returning id`
    )
      .trim()
      .split('\n')[0]
    const seal = (v: string) => encryptPassword(KEY, v)
    psql(
      db.name,
      `insert into sad.account_env_var (owner_id, subset_id, name, value_sealed) values
      ('person-1', '${backend}', 'API_TOKEN', '${seal(SECRET)}'), ('person-1', '${backend}', 'PORT', '${seal('8080')}'),
      ('person-1', '${frontend}', 'PUBLIC_KEY', '${seal(FRONT_SECRET)}')`
    )
    psql(
      db.name,
      `insert into sad.account_codebase_section (owner_id, codebase_id, section, description) values ('person-1', '${shop}', 'be', 'Run it with npm start.')`
    )
    psql(
      db.name,
      `insert into sad.account_codebase_link (owner_id, codebase_id, section, label, url, description, sort_order) values ('person-1', '${shop}', 'be', 'Repo', 'https://example.invalid/shop', '', 1)`
    )
    h = await startHost(
      fake,
      rig,
      createGuestSessions(() => clock, 60 * 60 * 1000)
    )
    await owner('POST', '/connection', { ...formFor(db), keyText: KEY.toString('base64') })
    before = hashRows()
  })
  afterAll(() => {
    restores.forEach((r) => r())
    h?.server.close()
    if (pgAvailable) {
      dropDatabase(db)
    }
  })

  const signIn = async (who: 'ann' | 'bob') => {
    const client = guestClient(h.port)
    const reply = await client.send('POST', '/orca-accounts/guest/sign-in', {
      username: who,
      password: `${who}-pass-1`
    })
    expect(reply.status).toBe(200)
    return client
  }

  it('lets nobody in without a CRM-checked sign-in, and keeps the owner out of the guest lane', async () => {
    const client = guestClient(h.port)
    expect(
      (
        await client.send('POST', '/orca-accounts/guest/sign-in', {
          username: 'ann',
          password: 'wrong'
        })
      ).status
    ).toBe(403)
    expect(
      (
        await client.send('POST', '/orca-accounts/guest/sign-in', {
          username: 'nobody',
          password: 'x'
        })
      ).status
    ).toBe(403)
    expect(client.cookie()).toBe('')
    const asOwner = await client.send('POST', '/orca-accounts/guest/sign-in', {
      username: 'owner',
      password: 'owner-pass-1'
    })
    expect(asOwner.status).toBe(403)
    expect(
      (await call(h.port, 'GET', '/orca-accounts/mine', undefined, { 'x-test-owner': '' })).status
    ).toBe(401)
    expect(
      (
        await call(h.port, 'POST', '/orca-accounts/guest/sign-in', {
          username: 'ann',
          password: 'ann-pass-1'
        })
      ).status
    ).toBe(403)
    expect(
      (
        await call(
          h.port,
          'POST',
          '/orca-accounts/guest/sign-in',
          { username: 'ann', password: 'ann-pass-1' },
          { 'x-orca-guest': '1', origin: 'https://evil.invalid' }
        )
      ).status
    ).toBe(403)
  })

  it('slows down guessing', async () => {
    const spare = await startHost(fake, rig, createGuestSessions())
    try {
      const client = guestClient(spare.port)
      const codes: number[] = []
      for (let i = 0; i < 7; i++) {
        codes.push(
          (
            await client.send('POST', '/orca-accounts/guest/sign-in', {
              username: 'ann',
              password: `bad-${i}`
            })
          ).status
        )
      }
      expect(codes).toEqual([403, 403, 403, 403, 403, 429, 429])
      expect(
        (
          await client.send('POST', '/orca-accounts/guest/sign-in', {
            username: 'ann',
            password: 'ann-pass-1'
          })
        ).status
      ).toBe(429)
    } finally {
      spare.server.close()
    }
  })

  it('does not let one person lock out another: wrong tries are counted per account and place together', async () => {
    const spare = await startHost(fake, rig, createGuestSessions())
    try {
      const attempt = async (who: string, password: string, from: string) =>
        (
          await guestClient(spare.port).send(
            'POST',
            '/orca-accounts/guest/sign-in',
            { username: who, password },
            { 'x-forwarded-for': from }
          )
        ).status
      // A place that is locked on one account...
      for (let i = 0; i < 5; i++) {
        expect(await attempt('ann', `bad-${i}`, '100.64.0.7')).toBe(403)
      }
      expect(await attempt('ann', 'ann-pass-1', '100.64.0.7')).toBe(429)
      // ...does not lock that person out from their own place, nor anybody else, nor the same place for another account.
      expect(await attempt('ann', 'ann-pass-1', '100.64.0.8')).toBe(200)
      expect(await attempt('bob', 'bob-pass-1', '100.64.0.9')).toBe(200)
      expect(await attempt('bob', 'bob-pass-1', '100.64.0.7')).toBe(200)
      // Guessing at one account from many places is still stopped, at a higher number for the account alone.
      let refused = 0
      for (let place = 1; place <= 8; place++) {
        for (let i = 0; i < 5; i++) {
          const status = await attempt('bob', `bad-${i}`, `100.64.5.${place}`)
          refused += status === 429 ? 1 : 0
        }
      }
      expect(refused).toBeGreaterThan(0)
      expect(await attempt('bob', 'bob-pass-1', '100.64.5.200')).toBe(429)
      expect(await attempt('ann', 'ann-pass-1', '100.64.5.200')).toBe(200)
      // A source named by a header only counts when the request came through this computer's own connector (loopback): here it did.
    } finally {
      spare.server.close()
    }
  })

  it('gives a person with no gift nothing, and every owner door stays shut to them', async () => {
    const ann = await signIn('ann')
    expect((await ann.send('GET', '/orca-accounts/status')).json).toMatchObject({
      role: 'guest',
      personName: 'Ann Made-Up'
    })
    expect((await ann.send('GET', '/orca-accounts/mine')).json).toEqual({ gifts: [] })
    for (const [m, p, b] of [
      ['GET', '/orca-accounts/codebases'],
      ['GET', '/orca-accounts/connection'],
      ['GET', '/orca-accounts/email'],
      ['GET', '/orca-accounts/platforms'],
      ['GET', '/orca-accounts/databases'],
      ['GET', '/orca-accounts/people'],
      ['GET', '/orca-accounts/gifts'],
      ['GET', `/orca-accounts/codebases/${shop}/tabs`],
      ['POST', `/orca-accounts/subsets/${backend}/reveal`, {}],
      ['POST', '/orca-accounts/connection/forget', {}],
      ['POST', '/orca-accounts/key/backup', { passphrase: 'a made up passphrase 1' }],
      [
        'POST',
        '/orca-accounts/gifts',
        { codebaseId: shop, subsetIds: [backend], personId: 'u-ann', days: 7 }
      ]
    ] as const) {
      const reply = await ann.send(m, p, b)
      expect(reply.status, `${m} ${p}`).toBe(403)
      expect(reply.raw).not.toContain(SECRET)
    }
    expect((await ann.send('POST', `/orca-accounts/mine/${shop}/open`, {})).status).toBe(404)
  })

  it('checks the gift on the server: only the named person, only the given sets, read only', async () => {
    const people = (await owner('GET', '/people')).json.people
    expect(people.map((p: { id: string }) => p.id).sort()).toEqual(['person-1', 'u-ann', 'u-bob'])
    const base = { codebaseId: shop, subsetIds: [backend], personId: 'u-ann', days: 7 }
    for (const [bad, expected] of [
      [{ ...base, days: 91 }, 400],
      [{ ...base, days: 0 }, 400],
      [{ ...base, subsetIds: [] }, 400],
      [{ ...base, subsetIds: [otherSet] }, 400],
      [{ ...base, personId: 'u-stranger' }, 400],
      [{ ...base, codebaseId: 'not-a-uuid' }, 404]
    ] as const) {
      expect((await owner('POST', '/gifts', bad)).status).toBe(expected)
    }
    const made = await owner('POST', '/gifts', base)
    expect(made.status).toBe(200)
    expect(made.json).toMatchObject({
      personName: 'Ann Made-Up',
      codebaseName: 'Made Up Shop',
      setNames: ['Backend'],
      state: 'active',
      opens: 0
    })
    const giftId = made.json.id
    const days =
      (new Date(made.json.expiresAt).getTime() - new Date(made.json.givenAt).getTime()) / 86_400_000
    expect(Math.round(days)).toBe(7)

    const ann = await signIn('ann')
    const list = (await ann.send('GET', '/orca-accounts/mine')).json.gifts
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ codebaseName: 'Made Up Shop', setNames: ['Backend'] })
    const opened = await ann.send('POST', `/orca-accounts/mine/${giftId}/open`, {})
    expect(opened.json.sections.be).toBe('Run it with npm start.')
    expect(opened.json.links).toEqual([
      { section: 'be', label: 'Repo', url: 'https://example.invalid/shop', description: '' }
    ])
    expect(opened.json.sets).toHaveLength(1)
    expect(opened.json.sets[0].variables.map((v: { name: string }) => v.name).sort()).toEqual([
      'API_TOKEN',
      'PORT'
    ])
    // Names only: not even a plain setting like PORT comes with its value.
    expect(opened.raw).not.toContain(SECRET)
    expect(opened.raw).not.toContain('8080')
    const logBefore = logged.length
    const shown = await ann.send('POST', `/orca-accounts/mine/${giftId}/reveal`, {
      subsetId: backend
    })
    // The log names the person who looked (their own id), never the owner's, and no value.
    const lines = logged
      .slice(logBefore)
      .filter((line) => line.includes('environment set revealed'))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain(`set ${backend} by guest u-ann at `)
    expect(lines[0]).not.toContain('person-1')
    expect(lines[0]).not.toContain(SECRET)
    expect(
      Object.fromEntries(
        shown.json.entries.map((e: { name: string; value: string }) => [e.name, e.value])
      )
    ).toEqual({ API_TOKEN: SECRET, PORT: '8080' })
    expect(
      (
        await ann.send('POST', `/orca-accounts/mine/${giftId}/reveal`, {
          subsetId: backend,
          name: 'PORT'
        })
      ).json.entries
    ).toEqual([{ name: 'PORT', value: '8080' }])
    const refused = await ann.send('POST', `/orca-accounts/mine/${giftId}/reveal`, {
      subsetId: frontend
    })
    expect(refused.status).toBe(404)
    expect(refused.raw).not.toContain(FRONT_SECRET)
    const nothing = await ann.send(
      'POST',
      `/orca-accounts/mine/00000000-0000-4000-8000-000000000000/reveal`,
      { subsetId: frontend }
    )
    expect(nothing.json).toEqual(refused.json)
    expect((await ann.send('PUT', `/orca-accounts/mine/${giftId}/reveal`, {})).status).toBe(405)
    const bob = await signIn('bob')
    expect((await bob.send('GET', '/orca-accounts/mine')).json).toEqual({ gifts: [] })
    expect((await bob.send('POST', `/orca-accounts/mine/${giftId}/open`, {})).json).toEqual(
      refused.json
    )
    expect(
      (await bob.send('POST', `/orca-accounts/mine/${giftId}/reveal`, { subsetId: backend })).json
    ).toEqual(refused.json)
    const row = (await owner('GET', '/gifts')).json.gifts.find(
      (g: { id: string }) => g.id === giftId
    )
    expect(row.opens).toBe(1)
    expect(row.firstOpenedAt).not.toBeNull()
    expect(row.recentOpens).toHaveLength(1)
  })

  it('reads the value at the moment the person asks: a change after giving shows, a disabled set does not', async () => {
    const ann = await signIn('ann')
    const [first] = (await ann.send('GET', '/orca-accounts/mine')).json.gifts
    psql(
      db.name,
      `update sad.account_env_var set value_sealed = '${encryptPassword(KEY, 'changed-made-up-value')}' where name = 'PORT'`
    )
    expect(
      (
        await ann.send('POST', `/orca-accounts/mine/${first.id}/reveal`, {
          subsetId: backend,
          name: 'PORT'
        })
      ).json.entries[0].value
    ).toBe('changed-made-up-value')
    psql(db.name, `update sad.account_env_subset set deleted_at = now() where id = '${backend}'`)
    expect(
      (await ann.send('POST', `/orca-accounts/mine/${first.id}/reveal`, { subsetId: backend }))
        .status
    ).toBe(404)
    psql(db.name, `update sad.account_env_subset set deleted_at = null where id = '${backend}'`)
  })

  it('ends a gift at its time and when the owner takes it back', async () => {
    const ann = await signIn('ann')
    const owned = (await owner('GET', '/gifts')).json.gifts[0]
    // Time runs out (this computer's clock moves on): the person gets nothing, the owner sees "expired".
    const realNow = Date.now
    Date.now = () => realNow() + 8 * 86_400_000
    try {
      expect((await ann.send('GET', '/orca-accounts/mine')).json).toEqual({ gifts: [] })
      expect(
        (await ann.send('POST', `/orca-accounts/mine/${owned.id}/reveal`, { subsetId: backend }))
          .status
      ).toBe(404)
      expect(
        (await owner('GET', '/gifts')).json.gifts.find((g: { id: string }) => g.id === owned.id)
          .state
      ).toBe('expired')
    } finally {
      Date.now = realNow
    }
    const made = await owner('POST', '/gifts', {
      codebaseId: shop,
      subsetIds: [backend, frontend],
      personId: 'u-ann',
      days: 3
    })
    expect(made.json.setNames.sort()).toEqual(['Backend', 'Frontend'])
    expect(
      (await ann.send('POST', `/orca-accounts/mine/${made.json.id}/reveal`, { subsetId: frontend }))
        .json.entries[0].value
    ).toBe(FRONT_SECRET)
    const taken = await owner('POST', `/gifts/${made.json.id}/take-back`)
    expect(taken.json.state).toBe('taken-back')
    expect(taken.json.takenBackAt).not.toBeNull()
    expect(
      (await ann.send('GET', '/orca-accounts/mine')).json.gifts.map((g: { id: string }) => g.id)
    ).not.toContain(made.json.id)
    expect(
      (await ann.send('POST', `/orca-accounts/mine/${made.json.id}/reveal`, { subsetId: frontend }))
        .status
    ).toBe(404)
    expect(
      (await owner('POST', '/gifts/00000000-0000-4000-8000-000000000000/take-back')).status
    ).toBe(404)
  })

  it('ends a guest sign-in after its time and at sign-out', async () => {
    const ann = await signIn('ann')
    expect((await ann.send('GET', '/orca-accounts/mine')).status).toBe(200)
    clock += 61 * 60 * 1000
    expect((await ann.send('GET', '/orca-accounts/mine')).status).toBe(401)
    clock = Date.now()
    const again = await signIn('ann')
    expect((await again.send('POST', '/orca-accounts/guest/sign-out', {})).status).toBe(200)
    expect((await again.send('GET', '/orca-accounts/mine')).status).toBe(401)
  })

  it('serves the gift page to a person who is not the owner, with a locked-down policy and no value', async () => {
    fake.ownerSignedIn = false
    try {
      const page = await call(h.port, 'GET', '/accounts', undefined, {
        'sec-fetch-dest': 'document'
      })
      expect(page.status).toBe(200)
      const csp = String(page.headers['content-security-policy'])
      expect(csp).toContain("default-src 'none'")
      expect(page.raw).not.toContain(SECRET)
      expect(csp).toContain(`'nonce-${/nonce="([^"]+)"/.exec(page.raw)?.[1]}'`)
    } finally {
      fake.ownerSignedIn = true
    }
    expect(
      (await call(h.port, 'GET', '/accounts', undefined, { 'sec-fetch-dest': 'document' })).status
    ).toBe(404)
  })

  it('has none of it until the owner switches it on', async () => {
    fake.giftsOn = false
    try {
      expect((await owner('GET', '/status')).json).toMatchObject({ role: 'owner', giftsOn: false })
      for (const [m, p, b] of [
        ['GET', '/people'],
        ['GET', '/gifts'],
        ['POST', '/gifts', { codebaseId: shop, subsetIds: [backend], personId: 'u-ann', days: 7 }],
        ['GET', '/mine'],
        ['POST', '/guest/sign-in', { username: 'ann', password: 'ann-pass-1' }]
      ] as const) {
        expect((await owner(m, p, b)).status, `${m} ${p}`).toBe(404)
      }
      fake.ownerSignedIn = false
      expect(
        (await call(h.port, 'GET', '/accounts', undefined, { 'sec-fetch-dest': 'document' })).status
      ).toBe(404)
      expect(
        (await call(h.port, 'GET', '/orca-accounts/status', undefined, { 'x-test-owner': '' })).json
      ).toEqual({ role: 'none', guestSignIn: false })
    } finally {
      fake.giftsOn = true
      fake.ownerSignedIn = true
    }
  })

  it('creates nothing in the database, keeps no value with a gift, and logs no value', async () => {
    expect(hashRows()).toBe(before)
    const gifts = readdirSync(join(rig.dataDir, 'accounts-projects')).filter(
      (f) => f === 'gift-list.json'
    )
    expect(gifts).toHaveLength(1)
    const everything = [
      ...readdirSync(join(rig.dataDir, 'accounts-projects')).map((f) =>
        readFileSync(join(rig.dataDir, 'accounts-projects', f), 'utf8')
      ),
      logged.join('\n'),
      PG_LOG ? readFileSync(PG_LOG, 'utf8') : ''
    ].join('\n')
    for (const needle of [
      SECRET,
      FRONT_SECRET,
      'changed-made-up-value',
      'ann-pass-1',
      'bob-pass-1',
      'owner-pass-1',
      'Made Up Shop',
      'Ann Made-Up'
    ]) {
      expect(everything, needle).not.toContain(needle)
    }
    expect(
      psql(
        db.name,
        "select count(*) from information_schema.schemata where schema_name not in ('public','information_schema','pg_catalog','pg_toast','sad')"
      ).trim()
    ).toMatch(/^0$|^\d$/)
  })
})
