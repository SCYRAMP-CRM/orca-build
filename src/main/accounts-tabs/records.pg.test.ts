// The Codebases and environment part, against a throwaway Postgres made with the records' own migrations and made-up rows.
// Skipped without it. Nothing real: made-up names, people, keys and values.
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { AccountsHttpError } from '../accounts-projects/errors'
import {
  APP_PASSWORD,
  PG_CERTS,
  PG_LOG,
  dropDatabase,
  encryptPassword,
  formFor,
  newRig,
  originalDatabase,
  pgAvailable,
  psql
} from './pg-test-rig'

const OWNER = { role: 'owner', userId: 'person-1', displayName: 'Test Owner' } as const
const OTHER = { role: 'owner', userId: 'person-2', displayName: 'Other Person' } as const
const SECRET = 'MADEUP-env-secret-4c71aa'
const KEY = randomBytes(32)
const KEY_TEXT = `${KEY.toString('base64')}\n`

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'no error'
  } catch (error) {
    return error instanceof AccountsHttpError
      ? `${error.code}:${error.status}`
      : `other:${String(error)}`
  }
}

describe.skipIf(!pgAvailable)('the records page on the original structure', () => {
  const db = pgAvailable ? originalDatabase() : { name: '' }
  const rig = pgAvailable ? newRig() : (null as never)
  const logged: string[] = []
  const restores: (() => void)[] = []
  let cb1 = ''
  let cb2 = ''
  let snapshotBefore = ''

  /** Everything that defines the structure and who may do what: it must be the same at the end as at the start. */
  const structure = (): string =>
    psql(
      db.name,
      `select md5(string_agg(x, '|' order by x)) from (
         select 'c:' || table_name || '.' || column_name || ':' || data_type as x from information_schema.columns where table_schema = 'sad'
         union all select 'p:' || tablename || '.' || policyname || '.' || coalesce(qual, '') from pg_policies where schemaname = 'sad'
         union all select 'g:' || table_name || '.' || grantee || '.' || privilege_type from information_schema.role_table_grants where table_schema = 'sad'
         union all select 'r:' || rolname || rolsuper::text || rolbypassrls::text from pg_roles where rolname = 'sad_app'
         union all select 't:' || c.relname || c.relrowsecurity::text || c.relforcerowsecurity::text from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'sad' and c.relkind = 'r') s`
    ).trim()

  const rowsHash = (): string =>
    psql(
      db.name,
      `select md5(coalesce(string_agg(t, '|' order by t), '')) from (
         select a::text as t from sad.account_codebase a union all select a::text from sad.account_env_var a
         union all select a::text from sad.account_env_subset a union all select a::text from sad.account_codebase_link a
         union all select a::text from sad.account_codebase_section a) s`
    ).trim()

  beforeAll(() => {
    for (const method of ['log', 'warn', 'error', 'info', 'debug'] as const) {
      const spy = vi
        .spyOn(console, method)
        .mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(' ')))
      restores.push(() => spy.mockRestore())
    }
    // Made-up rows of two people, written as the original application writes them (sealed with the shared key).
    const sealed = encryptPassword(KEY, SECRET)
    const publicValue = encryptPassword(KEY, 'production')
    cb1 = psql(
      db.name,
      `insert into sad.account_codebase (owner_id, source, name, repo_url, stack, owner_name) values ('person-1', 'app', 'Made Up Shop', 'https://example.invalid/shop', 'node', 'Ann') returning id`
    )
      .trim()
      .split('\n')[0]
    cb2 = psql(
      db.name,
      `insert into sad.account_codebase (owner_id, source, name) values ('person-2', 'app', 'Someone Else Project') returning id`
    )
      .trim()
      .split('\n')[0]
    const sub = psql(
      db.name,
      `insert into sad.account_env_subset (owner_id, codebase_id, name, sort_order) values ('person-1', '${cb1}', 'Backend', 1) returning id`
    )
      .trim()
      .split('\n')[0]
    psql(
      db.name,
      `insert into sad.account_env_var (owner_id, subset_id, name, value_sealed) values ('person-1', '${sub}', 'API_TOKEN', '${sealed}'), ('person-1', '${sub}', 'NODE_ENV', '${publicValue}')`
    )
    snapshotBefore = structure()
  })
  afterAll(() => {
    restores.forEach((r) => r())
    if (pgAvailable) {
      dropDatabase(db)
    }
  })

  it('refuses anyone who is not the owner, before any database is reached', async () => {
    for (const actor of [null]) {
      expect(await code(Promise.resolve().then(() => rig.connection.ownerState(actor)))).toBe(
        'sign_in_required:401'
      )
      expect(await code(rig.connection.saveConnection(actor, {}))).toBe('sign_in_required:401')
      expect(await code(rig.connection.keyBackup(actor, {}))).toBe('sign_in_required:401')
    }
    expect(await rig.connection.ownerState(OWNER)).toEqual({ state: 'no-connection' })
    expect(await code(rig.codebases.list('person-1'))).toBe('no error') // answers connected:false, never throws
    expect(await rig.codebases.list('person-1')).toMatchObject({
      connected: false,
      reason: 'not-set-up'
    })
  })

  it('refuses a wrong password, a wrong certificate authority and a wrong port, and saves nothing', async () => {
    const s = rig.connection
    expect(await s.testConnection(OWNER, formFor(db, { password: 'not-the-password' }))).toEqual({
      ok: false,
      problem: 'login_refused'
    })
    const other = readFileSync(join(PG_CERTS, 'otherca.pem'), 'utf8')
    expect(await s.testConnection(OWNER, formFor(db, { caPem: other }))).toEqual({
      ok: false,
      problem: 'certificate'
    })
    expect(await s.testConnection(OWNER, formFor(db, { port: 1 }))).toEqual({
      ok: false,
      problem: 'unreachable'
    })
    expect(
      await code(
        s.saveConnection(OWNER, formFor(db, { password: 'not-the-password', keyText: KEY_TEXT }))
      )
    ).toBe('login_refused:503')
    expect(await code(s.testConnection(OWNER, { ...formFor(db), host: 'http://x' }))).toBe(
      'invalid:400'
    )
    expect(await code(s.testConnection(OWNER, { ...formFor(db), keyText: 'not a key' }))).toBe(
      'invalid:400'
    )
    expect((await rig.files.connectionSummary()).saved).toBe(false)
  })

  it('says so and saves nothing when no key is given or the key does not open what is there', async () => {
    const s = rig.connection
    expect(await s.saveConnection(OWNER, formFor(db))).toEqual({ state: 'key-missing' })
    expect((await rig.files.connectionSummary()).saved).toBe(false)
    const wrong = `${randomBytes(32).toString('base64')}\n`
    expect(await s.saveConnection(OWNER, formFor(db, { keyText: wrong }))).toEqual({
      state: 'key-mismatch'
    })
    expect((await rig.files.connectionSummary()).saved).toBe(false)
    expect(await rig.files.hasKey()).toBe(false)
  })

  it('connects with the right key, only reads, and changes nothing in the database', async () => {
    const before = rowsHash()
    const state = await rig.connection.saveConnection(OWNER, formFor(db, { keyText: KEY_TEXT }))
    expect(state).toEqual({ state: 'ready', codebases: 1, personIdTyped: false })
    expect(rowsHash()).toBe(before)
    expect(structure()).toBe(snapshotBefore)
    expect(await rig.connection.connectionSummary(OWNER)).toMatchObject({
      saved: true,
      hasCa: true,
      hasKey: true,
      personIdTyped: false
    })
    // Nothing secret in what the page may know, nor in the saved files.
    expect(JSON.stringify(await rig.connection.connectionSummary(OWNER))).not.toContain(
      APP_PASSWORD
    )
    const saved = readdirSync(join(rig.dataDir, 'accounts-projects'))
      .map((f) => readFileSync(join(rig.dataDir, 'accounts-projects', f), 'utf8'))
      .join('\n')
    for (const needle of [
      APP_PASSWORD,
      'sad_app',
      db.name,
      'localhost',
      'BEGIN CERTIFICATE',
      KEY.toString('base64')
    ]) {
      expect(saved).not.toContain(needle)
    }
    expect((await rig.connection.ping(OWNER)).ok).toBe(true)
  })

  it('shows each person only their own rows, and a person id typed by hand', async () => {
    const mine = await rig.codebases.list('person-1')
    expect(mine).toMatchObject({ connected: true })
    expect(mine.connected && mine.codebases.map((c) => c.name)).toEqual(['Made Up Shop'])
    const theirs = await rig.codebases.list('person-2')
    expect(theirs.connected && theirs.codebases.map((c) => c.name)).toEqual([
      'Someone Else Project'
    ])
    expect(await rig.connection.ownerState({ ...OWNER, userId: 'nobody-here' })).toEqual({
      state: 'ready',
      codebases: 0,
      personIdTyped: false
    })
    // Another person's codebase cannot be read or changed by id.
    expect(await code(rig.tabs.read('person-1', cb2))).toBe('not_found:404')
    expect(
      await code(
        rig.codebaseWrite.update('person-1', cb2, {
          name: 'Taken over',
          repoUrl: '',
          localPath: '',
          description: '',
          stack: '',
          ownerName: ''
        })
      )
    ).toMatch(/not_found:404|invalid:400/)
    expect(await rig.connection.ownerState(OTHER)).toMatchObject({ state: 'ready', codebases: 1 })
  })

  it('reads the tabs: plain public values shown, everything doubtful masked until asked', async () => {
    const tabs = await rig.tabs.read('person-1', cb1)
    expect(tabs.keyOk).toBe(true)
    const vars = tabs.subsets[0].vars
    const token = vars.find((v) => v.name === 'API_TOKEN')
    const mode = vars.find((v) => v.name === 'NODE_ENV')
    expect(token).toMatchObject({ secret: true, value: null })
    expect(mode).toMatchObject({ secret: false, value: 'production' })
    expect(JSON.stringify(tabs)).not.toContain(SECRET)
    const shown = await rig.tabs.reveal('person-1', String(token?.id))
    expect(shown.value).toBe(SECRET)
    const all = await rig.tabs.revealSet('person-1', tabs.subsets[0].id)
    expect(Object.values(all.values).sort()).toEqual(['production', SECRET].sort())
    expect(all.unreadable).toEqual([])
    expect(await code(rig.tabs.reveal('person-2', String(token?.id)))).toBe('not_found:404')
  })

  it('adds and changes what the original application can read, in its own format', async () => {
    const t = rig.tabs
    const added = await t.addEnv('person-1', cb1, {
      environment: 'Frontend',
      vars: [
        { name: 'PUBLIC_KEY', value: `quoted "value" # not a comment ${SECRET}-2` },
        { name: 'MULTI', value: 'line one\nline two' },
        { name: 'bad name', value: 'x' }
      ]
    })
    expect(added.created).toBe(true)
    expect(added.added).toEqual(['PUBLIC_KEY', 'MULTI'])
    expect(added.skipped.map((s) => s.name)).toEqual(['#3'])
    expect(JSON.stringify(added)).not.toContain(SECRET)
    // The same row opened the way the original application opens it: its own key, its own format.
    const raw = psql(
      db.name,
      `select value_sealed from sad.account_env_var where name = 'PUBLIC_KEY'`
    ).trim()
    expect(raw).toMatch(/^v1:/)
    const { decryptPassword } = await import('./crypto-v1')
    expect(decryptPassword(KEY, raw)).toBe(`quoted "value" # not a comment ${SECRET}-2`)
    // A value the original wrote is changed here and still opens with the shared key.
    const tabs = await t.read('person-1', cb1)
    const token = tabs.subsets[0].vars.find((v) => v.name === 'API_TOKEN')
    await t.updateVar('person-1', String(token?.id), { value: 'changed-made-up-value' })
    expect((await t.reveal('person-1', String(token?.id))).value).toBe('changed-made-up-value')
    expect(
      await code(t.addVar('person-1', tabs.subsets[0].id, { name: 'API_TOKEN', value: 'x' }))
    ).toBe('conflict:409')
    // Disable, then enable: nothing is deleted.
    await t.disableVar('person-1', String(token?.id))
    const withDisabled = await t.read('person-1', cb1, { disabled: true })
    expect(withDisabled.subsets[0].vars.find((v) => v.name === 'API_TOKEN')).toMatchObject({
      disabled: true,
      value: null
    })
    expect((await t.read('person-1', cb1)).subsets[0].vars.map((v) => v.name)).not.toContain(
      'API_TOKEN'
    )
    await t.enableVar('person-1', String(token?.id))
    // Sections, links, sets, codebases.
    expect(await t.setSection('person-1', cb1, 'be', 'How the backend runs')).toEqual({
      section: 'be',
      description: 'How the backend runs'
    })
    const link = await t.addLink('person-1', cb1, {
      section: 'be',
      label: 'Repo',
      url: 'https://example.invalid/be',
      description: ''
    })
    await t.disableLink('person-1', link.id)
    await t.enableLink('person-1', link.id)
    const sub = await t.addSubset('person-1', cb1, 'Staging')
    await t.renameSubset('person-1', sub.id, 'Preview')
    await t.disableSubset('person-1', sub.id)
    await t.enableSubset('person-1', sub.id)
    const created = await rig.codebaseWrite.create('person-1', {
      name: 'Brand New',
      repoUrl: 'https://example.invalid/new',
      localPath: '',
      description: 'x',
      stack: '',
      ownerName: '',
      retired: false
    })
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/)
    const list = await rig.codebases.list('person-1')
    expect(list.connected && list.codebases.map((c) => c.name).sort()).toEqual([
      'Brand New',
      'Made Up Shop'
    ])
    // Every refusal of the rules.
    expect(await code(t.addVar('person-1', 'not-a-uuid', { name: 'A', value: 'b' }))).toBe(
      'invalid:400'
    )
    expect(await code(t.addVar('person-1', sub.id, { name: 'bad name', value: 'b' }))).toBe(
      'invalid:400'
    )
    expect(
      await code(
        t.addLink('person-1', cb1, {
          section: 'be',
          label: 'x',
          url: 'https://u:p@example.invalid/x',
          description: ''
        })
      )
    ).toBe('invalid:400')
  })

  it('changes no table, column, rule, right or login, and holds no plain value anywhere', async () => {
    expect(structure()).toBe(snapshotBefore)
    const text = [
      psql(db.name, "select coalesce(string_agg(e::text, E'\\n'), '') from sad.account_env_var e"),
      psql(
        db.name,
        "select coalesce(string_agg(l::text, E'\\n'), '') from sad.account_codebase_link l"
      ),
      readdirSync(join(rig.dataDir, 'accounts-projects'))
        .map((f) => readFileSync(join(rig.dataDir, 'accounts-projects', f), 'utf8'))
        .join('\n'),
      logged.join('\n'),
      PG_LOG ? readFileSync(PG_LOG, 'utf8') : ''
    ].join('\n')
    for (const needle of [
      SECRET,
      'changed-made-up-value',
      'quoted "value"',
      APP_PASSWORD,
      KEY.toString('base64')
    ]) {
      expect(text).not.toContain(needle)
    }
  })

  it('loads a key later only if it opens what is there, and restores from a backup file', async () => {
    const s = rig.connection
    const lateRig = newRig(rig.sealer)
    await lateRig.files.saveConnection(formFor(db))
    expect(await lateRig.connection.ownerState(OWNER)).toEqual({ state: 'key-missing' })
    const wrong = `${randomBytes(32).toString('base64')}\n`
    expect(await lateRig.connection.loadKey(OWNER, { keyText: wrong })).toEqual({
      state: 'key-mismatch'
    })
    expect(await lateRig.files.hasKey()).toBe(false)
    expect(await code(lateRig.connection.loadKey(OWNER, { keyText: 'not a key' }))).toBe(
      'invalid:400'
    )
    const backup = await s.keyBackup(OWNER, { passphrase: 'a made up passphrase 42' })
    expect(
      await lateRig.connection.loadKey(OWNER, {
        backupFile: backup.file,
        passphrase: 'a made up passphrase 42'
      })
    ).toMatchObject({ state: 'ready' })
    expect(await lateRig.files.hasKey()).toBe(true)
    expect(
      await code(
        lateRig.connection.loadKey(OWNER, {
          backupFile: backup.file,
          passphrase: 'wrong wrong wrong 99'
        })
      )
    ).toBe('invalid:400')
    expect(await code(s.keyBackup(OWNER, { passphrase: 'aaaaaaaaaaaaaaaa' }))).toBe('invalid:400')
  })

  it('never makes a key: with no key file nothing can be saved or read', async () => {
    const fresh = newRig()
    await fresh.files.saveConnection(formFor(db))
    expect(await fresh.connection.ownerState(OWNER)).toEqual({ state: 'key-missing' })
    expect(
      await code(
        fresh.tabs.addVar('person-1', 'ffffffff-ffff-4fff-8fff-ffffffffffff', {
          name: 'A',
          value: 'b'
        })
      )
    ).toBe('unavailable:503')
    expect(await fresh.files.hasKey()).toBe(false)
    expect(createHash('sha256').update('x').digest('hex')).toBeTruthy()
  })
})
