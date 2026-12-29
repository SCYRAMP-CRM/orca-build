import assert from 'node:assert/strict'
import { describe, test } from 'vitest'
import {
  NO_CODEBASE_FILTERS,
  codebaseFiltersOn,
  countEnvVars,
  filterChoices,
  filterCodebases,
  looksSecret,
  safeCodebaseRows,
  safeText,
  safeUrl,
  type CodebaseRow
} from './codebase-accounts'

describe('secrets never pass', () => {
  test('addresses: plain ones are kept; a login or password in the address, a connection string, a secret query parameter, a token shape or a too long text are hidden', () => {
    for (const ok of [
      'https://github.com/org/repo.git',
      'https://github.com/org/a-very-long-repository-name-that-goes-on-and-on-and-on/tree/some/long/branch',
      'git@github.com:org/repo.git',
      'ssh://git@host.example/org/repo.git',
      'https://app.vercel.app/',
      'https://supabase.com/dashboard/project/abcdefghijklmnopqrst',
      'Supabase console'
    ]) {
      assert.deepEqual(safeUrl(ok), { url: ok, hidden: false }, ok)
    }
    for (const bad of [
      'https://user:pass@github.com/org/repo.git',
      'https://gh' + 'p_abcdefghijklmnopqrstuvwxyz0123456789@github.com/org/repo.git',
      'https://oauth2@gitlab.com/org/repo.git',
      'postgresql' + '://postgres:hunter2@db.example.com:5432/postgres',
      'postgres' + '://u@h/db',
      'mongodb+srv://a:b@cluster.example.net/db',
      'https://example.com/hook?token=abc123',
      'https://example.com/hook?api_key=abc123',
      'https://example.com/hook?key=abc123&x=1',
      'https://example.com/file?sig=abcdef',
      'https://example.com/file?password=abcdef',
      'https://example.com/path/gh' + 'p_abcdefghijklmnopqrstuvwxyz0123',
      'ftp://example.com/file',
      'x'.repeat(501),
      'password: hunter2',
      'sk' + '_live_abcdefghijklmnopqrstuvwx',
      'AK' + 'IAABCDEFGHIJKLMNOP'
    ]) {
      const r = safeUrl(bad)
      assert.deepEqual(r, { url: null, hidden: true }, bad.slice(0, 40))
    }
    assert.deepEqual(safeUrl(null), { url: null, hidden: false })
    assert.deepEqual(safeUrl('   '), { url: null, hidden: false })
    assert.deepEqual(safeUrl('https://[bad'), { url: null, hidden: true })
  })

  test('notes: kept when plain; hidden when they say a password, token or key, hold a token shape, a private key block or a long bare string', () => {
    assert.deepEqual(safeText('Backend repository'), { text: 'Backend repository', hidden: false })
    assert.deepEqual(safeText('  two\r\nlines  '), { text: 'two\nlines', hidden: false })
    assert.deepEqual(safeText(''), { text: null, hidden: false })
    assert.deepEqual(safeText(42), { text: null, hidden: false })
    for (const bad of [
      'password: hunter2',
      'the token is abc',
      'API key = zzz',
      'Postgres url postgresql' + '://u:p@h/db',
      '-----BEGIN RSA PRIVATE KEY-----',
      'gh' + 'p_abcdefghijklmnopqrstuvwxyz0123',
      'eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.abcdefghijklmnop',
      'abcdefghijklmnopqrstuvwxyzabcdefghijklmnop12',
      'client secret in 1Password'
    ]) {
      assert.deepEqual(safeText(bad), { text: null, hidden: true }, bad.slice(0, 30))
    }
    assert.equal(safeText('word '.repeat(1500)).text?.length, 5000)
    assert.equal(looksSecret('Vercel link for the frontend; sign-in email'), false)
  })

  test('the .env: only its NAME=value lines are counted', () => {
    assert.equal(
      countEnvVars('A=1\n# comment\n\nB = two\nexport C=3\nnot a variable\n  D=4\r\n=nope\n1X=bad'),
      4
    )
    assert.equal(countEnvVars(''), 0)
    assert.equal(countEnvVars(null), 0)
    assert.equal(countEnvVars('SECRET_TOKEN=abc'), 1)
  })
})

const row = (n: number, o: Partial<CodebaseRow> = {}): CodebaseRow => ({
  id: `c${n}`,
  name: `Code ${n}`,
  repoUrl: `https://github.com/org/r${n}`,
  repoHidden: false,
  localPath: null,
  note: null,
  noteHidden: false,
  stack: 'Next.js',
  owner: null,
  services: [],
  hasEnv: false,
  envCount: 0,
  retired: false,
  updatedAt: null,
  details: [],
  platforms: [],
  ...o
})

describe('the whitelist mapper', () => {
  test('keeps only the known fields, runs the secret guards again, drops rows without id or name, and puts live ones first, by name', () => {
    const rows = safeCodebaseRows([
      { id: 'b', name: 'Beta', retired: true, secretField: 'x', envContent: 'A=1', password: 'pw' },
      {
        id: 'a',
        name: 'Alpha',
        repoUrl: 'https://u:p@github.com/o/r.git',
        note: 'password: x',
        details: [
          {
            id: 'd1',
            name: 'DB',
            url: 'postgres' + '://u:p@h/db',
            note: 'ok',
            kind: 'database',
            password: 'zz'
          },
          { id: '', name: 'x' },
          { id: 'd2', name: 'Repo', kind: 'weird', url: 'https://github.com/o/r' }
        ],
        platforms: [
          {
            id: 'p1',
            platform: 'vercel',
            password: 'pw',
            hasPassword: true,
            parts: ['be', 'x', 'fe']
          },
          { id: 'p2' }
        ]
      },
      { id: 'c' },
      null,
      { id: 'z', name: 'Zulu', hasEnv: true, envCount: 3.7, services: [' A ', '', 5] }
    ])!
    assert.deepEqual(
      rows.map((r) => r.name),
      ['Alpha', 'Zulu', 'Beta']
    )
    const a = rows[0]
    assert.deepEqual(
      { url: a.repoUrl, hidden: a.repoHidden, note: a.note, noteHidden: a.noteHidden },
      { url: null, hidden: true, note: null, noteHidden: true }
    )
    assert.deepEqual(
      a.details.map((d) => ({ name: d.name, url: d.url, urlHidden: d.urlHidden, kind: d.kind })),
      [
        { name: 'DB', url: null, urlHidden: true, kind: 'database' },
        { name: 'Repo', url: 'https://github.com/o/r', urlHidden: false, kind: null }
      ]
    )
    assert.deepEqual(
      a.platforms.map((p) => ({
        platform: p.platform,
        hasPassword: p.hasPassword,
        parts: p.parts
      })),
      [{ platform: 'vercel', hasPassword: true, parts: ['be', 'fe'] }]
    )
    assert.deepEqual(
      { env: rows[1].hasEnv, n: rows[1].envCount, services: rows[1].services },
      { env: true, n: 3, services: ['A'] }
    )
    assert.ok(
      !JSON.stringify(rows).includes('secretField') &&
        !JSON.stringify(rows).includes('"pw"') &&
        !JSON.stringify(rows).includes('A=1') &&
        !JSON.stringify(rows).includes('zz')
    )
    assert.equal(safeCodebaseRows({ nope: 1 }), null)
    assert.deepEqual(safeCodebaseRows([]), [])
  })
  test('a row the database says is hidden stays hidden, whatever text came with it', () => {
    const r = safeCodebaseRows([
      {
        id: 'a',
        name: 'A',
        repoUrl: 'https://github.com/o/r',
        repoHidden: true,
        note: 'plain',
        noteHidden: true
      }
    ])![0]
    assert.deepEqual(
      { u: r.repoUrl, h: r.repoHidden, n: r.note, nh: r.noteHidden },
      { u: null, h: true, n: null, nh: true }
    )
  })
})

describe("the CRM Codebases page's filters", () => {
  const rows = [
    row(1, {
      name: 'CRM',
      owner: 'Asha',
      services: ['Billing', 'Portal'],
      stack: 'Next.js, Postgres'
    }),
    row(2, { name: 'Agent', owner: null, services: [], stack: 'Node', localPath: 'C:/code/agent' }),
    row(3, {
      name: 'Old site',
      retired: true,
      owner: 'Asha',
      services: ['Portal'],
      stack: 'PHP',
      note: 'legacy'
    })
  ]
  test('live only to start with, then all or retired only', () => {
    assert.deepEqual(
      filterCodebases(rows, NO_CODEBASE_FILTERS).map((r) => r.name),
      ['CRM', 'Agent']
    )
    assert.deepEqual(filterCodebases(rows, { ...NO_CODEBASE_FILTERS, status: 'all' }).length, 3)
    assert.deepEqual(
      filterCodebases(rows, { ...NO_CODEBASE_FILTERS, status: 'retired' }).map((r) => r.name),
      ['Old site']
    )
  })
  test('search covers name, repository, path, note, stack, owner and products, in any case', () => {
    const all = { ...NO_CODEBASE_FILTERS, status: 'all' as const }
    for (const [q, n] of [
      ['crm', 1],
      ['GITHUB.COM/ORG/R2', 1],
      ['code/agent', 1],
      ['legacy', 1],
      ['postgres', 1],
      ['asha', 2],
      ['portal', 2],
      ['  ', 3],
      ['nothing', 0]
    ] as const)
      assert.equal(filterCodebases(rows, { ...all, search: q }).length, n, q)
  })
  test('owner (anyone / nobody yet / a person), product (any / shared tooling / one) and stack contains', () => {
    const all = { ...NO_CODEBASE_FILTERS, status: 'all' as const }
    assert.deepEqual(
      filterCodebases(rows, { ...all, owner: 'none' }).map((r) => r.name),
      ['Agent']
    )
    assert.deepEqual(
      filterCodebases(rows, { ...all, owner: 'Asha' }).map((r) => r.name),
      ['CRM', 'Old site']
    )
    assert.deepEqual(
      filterCodebases(rows, { ...all, service: 'none' }).map((r) => r.name),
      ['Agent']
    )
    assert.deepEqual(
      filterCodebases(rows, { ...all, service: 'Portal' }).map((r) => r.name),
      ['CRM', 'Old site']
    )
    assert.deepEqual(
      filterCodebases(rows, { ...all, stack: ' next' }).map((r) => r.name),
      ['CRM']
    )
    assert.deepEqual(
      filterCodebases(rows, { ...all, owner: 'Asha', service: 'Billing' }).map((r) => r.name),
      ['CRM']
    )
  })
  test('"a filter is on" means anything but the start, and the choices are the distinct owners and products, sorted', () => {
    assert.equal(codebaseFiltersOn(NO_CODEBASE_FILTERS), false)
    for (const f of [
      { search: 'x' },
      { stack: 'x' },
      { owner: 'none' },
      { service: 'none' },
      { status: 'all' as const }
    ])
      assert.equal(codebaseFiltersOn({ ...NO_CODEBASE_FILTERS, ...f }), true)
    assert.deepEqual(filterChoices(rows), { owners: ['Asha'], services: ['Billing', 'Portal'] })
  })
})
