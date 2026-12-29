import assert from 'node:assert/strict'
import { describe, test } from 'vitest'
import type { CodebaseDetail, CodebaseRow } from './codebase-accounts'
import {
  CARD_SORTS,
  TAB_ORDER_DEFAULT,
  TAB_ORDER_FIVE,
  filledWords,
  glance,
  isCardSort,
  listWords,
  shortAddress,
  sortCards,
  tabAria,
  tabLabel
} from './codebase-glance'

let n = 0
const detail = (
  kind: CodebaseDetail['kind'],
  over: Partial<CodebaseDetail> = {}
): CodebaseDetail => ({
  id: `d${++n}`,
  name: `Row ${n}`,
  kind,
  url: `https://example.org/${n}`,
  urlHidden: false,
  note: null,
  noteHidden: false,
  disabled: false,
  emailId: null,
  emailAddress: null,
  ...over
})
const row = (over: Partial<CodebaseRow> = {}): CodebaseRow => ({
  id: `c${++n}`,
  name: 'Codebase',
  repoUrl: null,
  repoHidden: false,
  localPath: null,
  note: null,
  noteHidden: false,
  stack: null,
  owner: null,
  services: [],
  hasEnv: false,
  envCount: 0,
  retired: false,
  updatedAt: null,
  details: [],
  platforms: [],
  ...over
})

describe('what a card says about one codebase', () => {
  test('a bare codebase (only a name): all four fields are empty and counted, the chips are plain', () => {
    const g = glance(row(), false)
    assert.deepEqual(
      g.fields.map((f) => [f.id, f.filled]),
      [
        ['repo', false],
        ['stack', false],
        ['owner', false],
        ['about', false]
      ]
    )
    assert.deepEqual(
      g.tabs.map((t) => [t.id, t.label, t.count]),
      [
        ['fe', 'Frontend', 0],
        ['be', 'Backend', 0],
        ['database', 'DB', 0]
      ]
    )
    assert.deepEqual([g.filled, g.total], [0, 4])
    assert.equal(filledWords(g), '0 of 4 filled in')
  })

  test('a rich codebase: every field is filled, with what is there in a few words', () => {
    const g = glance(
      row({
        repoUrl: 'https://github.com/acme/sample.git',
        stack: 'Next.js, Supabase',
        owner: 'Asha',
        note: 'The portal'
      }),
      false
    )
    assert.deepEqual([g.filled, g.total], [4, 4])
    assert.deepEqual(
      g.fields.map((f) => f.summary),
      ['github.com/acme/sample', 'Next.js, Supabase', 'Asha', null],
      'a description is counted but its words are not on the card'
    )
    assert.equal(filledWords(g), '4 of 4 filled in')
  })

  test('the product / service is not a gap: "Shared tooling" (none) is a real answer, so it is not counted', () => {
    assert.deepEqual(
      glance(row({ services: [] }), false).fields.map((f) => f.id),
      ['repo', 'stack', 'owner', 'about']
    )
    assert.equal(glance(row({ services: ['Sample'] }), false).total, 4)
  })

  test('the chips follow the codebase window: Frontend, Backend, DB by default; the old names and Deployment when Settings shows the five; the same four fields are counted either way; Env is never a chip', () => {
    assert.deepEqual(TAB_ORDER_DEFAULT, ['fe', 'be', 'database'])
    assert.deepEqual(TAB_ORDER_FIVE, ['be', 'fe', 'deployment', 'database'])
    const g = glance(row({ stack: 's' }), true)
    assert.deepEqual(
      g.tabs.map((t) => t.id),
      ['be', 'fe', 'deployment', 'database']
    )
    assert.deepEqual(
      g.tabs.map((t) => t.label),
      ['BE', 'FE', 'Deployment', 'Database']
    )
    assert.deepEqual([g.filled, g.total], [1, 4])
    assert.deepEqual(
      [
        tabLabel('fe', false),
        tabLabel('be', false),
        tabLabel('database', false),
        tabLabel('fe', true),
        tabLabel('database', true)
      ],
      ['Frontend', 'Backend', 'DB', 'FE', 'Database']
    )
    for (const five of [false, true])
      assert.ok(!glance(row(), five).tabs.some((t) => (t.id as string) === 'env'))
  })

  test('a repository or note that looked like a secret is "hidden": it counts as filled, and the card never gets its text', () => {
    const g = glance(row({ repoHidden: true, noteHidden: true }), false)
    assert.deepEqual(g.repo, { url: null, hidden: true, fromRow: false })
    assert.deepEqual([g.fields[0].filled, g.fields[0].summary], [true, 'hidden'])
    assert.deepEqual([g.fields[3].filled, g.fields[3].summary], [true, 'hidden'])
  })

  test('with no address of its own a codebase shows its first live GitHub row; its own address wins; a switched-off row or a row with no address is ignored', () => {
    const r = row({
      details: [
        detail('github', { url: 'https://github.com/acme/fe', disabled: true }),
        detail('github', { url: 'https://github.com/acme/be' }),
        detail('other')
      ]
    })
    const g = glance(r, false)
    assert.deepEqual(g.repo, { url: 'https://github.com/acme/be', hidden: false, fromRow: true })
    assert.equal(g.fields[0].filled, true)
    const own = glance(
      row({
        repoUrl: 'https://github.com/acme/own',
        details: [detail('github', { url: 'https://github.com/acme/be' })]
      }),
      false
    )
    assert.deepEqual(own.repo, {
      url: 'https://github.com/acme/own',
      hidden: false,
      fromRow: false
    })
    assert.equal(
      glance(row({ details: [detail('github', { url: null })] }), false).fields[0].filled,
      false
    )
  })

  test("the CRM's own Deployment and Database rows are what a chip can count (the window lists them under the tabs); other kinds and switched-off rows do not; the rest of the chips say no number", () => {
    const r = row({
      details: [
        detail('deployment'),
        detail('database'),
        detail('database', { disabled: true }),
        detail('github')
      ]
    })
    const by = Object.fromEntries(glance(r, true).tabs.map((t) => [t.id, t.count]))
    assert.deepEqual(by, { be: 0, fe: 0, deployment: 1, database: 1 })
    assert.deepEqual(Object.fromEntries(glance(r, false).tabs.map((t) => [t.id, t.count])), {
      fe: 0,
      be: 0,
      database: 1
    })
    // Only the GitHub row (it is the repository) is filled in; the Deployment and Database rows the chips count do not change what is counted.
    assert.deepEqual(
      [glance(r, false).filled, glance(r, false).total],
      [1, 4],
      'the chips never change what is counted as filled in'
    )
  })

  test('the words of an empty field are a gentle "Add ...", and a screen reader hears what each chip is and does', () => {
    const g = glance(
      row({ stack: 'Next.js', details: [detail('database'), detail('database')] }),
      false
    )
    assert.deepEqual(
      g.fields.map((f) => f.add),
      ['Add repository', 'Add stack', 'Add owner', 'Add a description']
    )
    assert.equal(tabAria(g.tabs[0]), 'Frontend. Open it.')
    assert.equal(tabAria(g.tabs[2]), 'DB: 2 links. Open it.')
    assert.equal(
      tabAria(glance(row({ details: [detail('database')] }), false).tabs[2]),
      'DB: 1 link. Open it.'
    )
  })

  test('the missing fields read as a list: "repository", "repository and owner", "repository, owner and stack"', () => {
    assert.equal(listWords([]), '')
    assert.equal(listWords(['repository']), 'repository')
    assert.equal(listWords(['repository', 'owner']), 'repository and owner')
    assert.equal(listWords(['repository', 'owner', 'stack']), 'repository, owner and stack')
  })

  test('an address is shortened for the card: no scheme, no login, no trailing slash, no ".git"; "git@host:path" reads the same way', () => {
    assert.equal(shortAddress('https://github.com/acme/sample.git'), 'github.com/acme/sample')
    assert.equal(shortAddress('http://gitlab.example.org/a/b/'), 'gitlab.example.org/a/b')
    assert.equal(shortAddress('git@github.com:acme/sample.git'), 'github.com/acme/sample')
    assert.equal(shortAddress('ssh://git@host.example/acme/sample'), 'host.example/acme/sample')
    assert.equal(shortAddress('  https://example.org  '), 'example.org')
  })

  test('nothing but words, counts and one address comes out: no link label, no note text, no variable name or value', () => {
    const r = row({
      repoUrl: 'https://github.com/acme/sample',
      note: 'ANOTE',
      details: [detail('database', { name: 'ALABEL', note: 'DNOTE' })]
    })
    const text = JSON.stringify(glance(r, true))
    for (const bad of [
      'ANOTE',
      'ALABEL',
      'DNOTE',
      'value',
      'sealed',
      'password',
      'secret',
      'token'
    ])
      assert.ok(!text.includes(bad), bad)
  })
})

describe('the order of the cards', () => {
  const a = row({
    id: 'a',
    name: 'Alpha',
    owner: 'Zed',
    updatedAt: '2026-11-01T00:00:00.000Z',
    repoUrl: 'https://x.org/a',
    stack: 's',
    note: 'n'
  }) // 4 of 4
  const b = row({ id: 'b', name: 'Bravo', owner: null, updatedAt: null }) // 0 of 4
  const c = row({
    id: 'c',
    name: 'Charlie',
    owner: 'Amy',
    updatedAt: '2026-11-10T00:00:00.000Z',
    stack: 's'
  }) // 2 of 4
  const ids = (rows: CodebaseRow[]) => rows.map((r) => r.id).join('')

  test('by name, by how much is missing (least first, or most), by date (newest first) and by owner; nothing with a date or an owner goes last', () => {
    const rows = [c, a, b]
    assert.equal(ids(sortCards(rows, 'name')), 'abc')
    assert.equal(ids(sortCards(rows, 'gaps')), 'bca')
    assert.equal(ids(sortCards(rows, 'complete')), 'acb')
    assert.equal(ids(sortCards(rows, 'updated')), 'cab')
    assert.equal(ids(sortCards(rows, 'owner')), 'cab')
    assert.equal(ids(rows), 'cab', 'the list given is not touched')
  })

  test('equal codebases keep the name order, so a second sort never shuffles them', () => {
    const x = row({ id: 'x', name: 'Xylo' })
    const y = row({ id: 'y', name: 'Yarn' })
    const w = row({ id: 'w', name: 'Wren' })
    assert.equal(ids(sortCards([y, x, w], 'gaps')), 'wxy')
    assert.equal(ids(sortCards([y, x, w], 'complete')), 'wxy')
    assert.equal(ids(sortCards([y, x, w], 'updated')), 'wxy')
  })

  test('the choices are named, unique, and checked', () => {
    assert.deepEqual(
      CARD_SORTS.map((o) => o.value),
      ['name', 'gaps', 'complete', 'updated', 'owner']
    )
    assert.equal(new Set(CARD_SORTS.map((o) => o.label)).size, CARD_SORTS.length)
    assert.ok(isCardSort('gaps') && !isCardSort('table') && !isCardSort(null))
  })
})
