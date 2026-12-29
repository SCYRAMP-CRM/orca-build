import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TestTree } from './engine-test-tree.ts'
import type { Row } from './store.ts'

let tree: TestTree
beforeEach(async () => {
  tree = await new TestTree().scyramp()
})
afterEach(() => tree.end())

describe('one node, many structures', () => {
  it('moves a node in Mine and leaves Main as it was', async () => {
    const main = await tree.outline()
    const mine = await tree.owner('structure.create', { kind: 'changes' })
    await tree.owner('node.move', {
      structure: mine.id,
      id: tree.ids['1cal'],
      parent: tree.ids.Product
    })
    expect(await tree.outline()).toBe(main)
    const { cards } = await tree.owner('tree.open', { structure: mine.id, node: tree.ids.Product })
    expect(cards[0]).toMatchObject({ name: '1cal', mark: 'moved', main: { name: 'Feasibility' } })
    const under = await tree.owner('tree.open', {
      structure: mine.id,
      node: tree.ids.Feasibility,
      marks: true
    })
    expect(under.cards.filter((card: Row) => card.ghost).map((card: Row) => card.name)).toEqual([
      '1cal'
    ])
    const { differ, same } = await tree.owner('structure.compare', { structure: mine.id })
    expect(differ).toMatchObject([
      { name: '1cal', here: { name: 'Product' }, main: { name: 'Feasibility' } }
    ])
    expect(same).toBe(0)
    await tree.owner('node.unplace', { structure: mine.id, id: tree.ids['1cal'] })
    expect(await tree.outline(mine.id)).toBe(main)
  })

  it('names the old and the new parent to open pages, also when the old place came from Main', async () => {
    const mine = await tree.owner('structure.create', { kind: 'changes' })
    const moved = [tree.ids['1cal'], tree.ids.Product, tree.ids.Feasibility].sort()
    const { change } = await tree.owner('node.move', {
      structure: mine.id,
      id: tree.ids['1cal'],
      parent: tree.ids.Product
    })
    const after = await tree.owner('changes.after', { change: change - 1 })
    expect(after.nodes.sort()).toEqual(moved)
    await tree.owner('undo', { change })
    const back = await tree.owner('changes.after', { change })
    expect(back.nodes.sort()).toEqual(moved)
  })

  it('starts empty, takes one branch over and keeps what is already placed', async () => {
    const own = await tree.owner('structure.create', { kind: 'blank', name: 'Own' })
    expect(own).toMatchObject({ placed: 0, notPlaced: 7 })
    const at = { structure: own.id }
    await tree.owner('node.move', { ...at, id: tree.ids.Teaching, parent: null })
    const { placed } = await tree.owner('structure.takeBranch', {
      ...at,
      node: tree.ids.Feasibility,
      parent: tree.ids.Teaching
    })
    expect(placed).toBe(3)
    expect(await tree.outline(own.id)).toBe('Teaching\n  Feasibility\n    Consultancy\n    1cal')
    const { total } = await tree.owner('tree.unplaced', at)
    expect(total).toBe(3)
  })

  it('puts a node typed into Mine into Main too, as a first guess the worker looks at', async () => {
    const mine = await tree.owner('structure.create', { kind: 'changes' })
    const { card } = await tree.add('Workshops', 'Teaching', { structure: mine.id })
    expect(card.mark).toBe('yours')
    const inMain = await tree.owner('tree.path', { node: card.id })
    expect(inMain.path.map((step: Row) => step.name)).toContain('Teaching')
    const { jobs } = await tree.worker('work.next')
    expect(jobs).toMatchObject([{ kind: 'place', nodes: [card.id] }])
    await tree.worker('main.apply', {
      title: 'x',
      moves: [{ id: card.id, parent: tree.ids.Product }]
    })
    const after = await tree.owner('node.get', { structure: mine.id, id: card.id })
    expect(after.path.map((step: Row) => step.name)).toContain('Teaching')
  })

  it('refuses a loop, also when Main moves above a place somebody chose', async () => {
    const down = { id: tree.ids.Services, parent: tree.ids.Teaching }
    await expect(tree.owner('node.move', down)).rejects.toMatchObject({ code: 'loop' })
    const mine = await tree.owner('structure.create', { kind: 'changes' })
    await tree.owner('node.move', {
      structure: mine.id,
      id: tree.ids.Product,
      parent: tree.ids.Teaching
    })
    await tree.owner('node.move', { id: tree.ids.Services, parent: tree.ids.Product })
    const { placed } = (await tree.owner('structure.list')).structures[1]
    expect(placed).toBe(7)

    const path = await tree.owner('tree.path', { structure: mine.id, node: tree.ids['1cal'] })
    expect(path.path[0].name).toBe('Scyramp')
  })

  it('keeps the order asked for', async () => {
    const names = async (): Promise<string[]> =>
      (await tree.owner('tree.open', { node: tree.ids.Feasibility })).cards.map((c: Row) => c.name)
    expect(await names()).toEqual(['Consultancy', 'Teaching', '1cal'])
    const move = (after: string | null) =>
      tree.owner('node.move', { id: tree.ids['1cal'], parent: tree.ids.Feasibility, after })
    await move(null)
    expect(await names()).toEqual(['1cal', 'Consultancy', 'Teaching'])
    await move(tree.ids.Consultancy!)
    expect(await names()).toEqual(['Consultancy', '1cal', 'Teaching'])
  })
})

describe('versions and taking back', () => {
  it('brings a branch back while later nodes and facts stay', async () => {
    const before = await tree.outline()
    const { change } = await tree.owner('health')
    await tree.owner('node.move', { id: tree.ids.Teaching, parent: tree.ids.Product })
    await tree.add('Workshops', 'Teaching')
    await tree.owner('fact.add', {
      node: tree.ids.Teaching,
      text: 'Two classes a week.',
      anyway: true
    })
    const { moved, stayed } = await tree.owner('version.back', { node: null, to: change })
    expect(moved).toBe(1)
    expect(stayed).toMatchObject([{ name: 'Workshops' }])
    expect((await tree.outline()).replace(/\n *Workshops/, '')).toBe(before)
    const { facts } = await tree.owner('node.get', { id: tree.ids.Teaching })
    expect(facts).toHaveLength(1)
    const { versions } = await tree.owner('version.list')
    expect(versions[0]).toMatchObject({ title: 'Went back: the whole tree', moved: 1 })
  })

  it('brings back a branch whose top went below one of its own nodes', async () => {
    const before = await tree.outline()
    const { change } = await tree.owner('health')
    await tree.owner('node.move', { id: tree.ids.Teaching, parent: null })
    await tree.owner('node.move', { id: tree.ids.Feasibility, parent: tree.ids.Teaching })
    await tree.owner('version.back', { node: tree.ids.Feasibility, to: change })
    expect(await tree.outline()).toBe(before)
  })

  it('takes one change back, and refuses when it was changed again', async () => {
    const before = await tree.outline()
    const { change } = await tree.owner('node.move', {
      id: tree.ids.Teaching,
      parent: tree.ids.Product
    })
    await tree.owner('undo', { change })
    expect(await tree.outline()).toBe(before)
    await expect(tree.owner('undo', { change })).rejects.toMatchObject({ code: 'conflict' })
    const first = await tree.owner('node.move', { id: tree.ids.Teaching, parent: tree.ids.Product })
    await tree.owner('node.move', { id: tree.ids.Teaching, parent: tree.ids.Services })
    await expect(tree.owner('undo', { change: first.change })).rejects.toMatchObject({
      code: 'conflict'
    })
  })

  it('takes back a rename, a note and a merge with everything that went along', async () => {
    const id = tree.ids.Teaching!
    const edit = await tree.owner('node.edit', {
      id,
      name: 'Training',
      note: 'new',
      otherNames: ['Coaching']
    })
    await tree.owner('undo', { change: edit.change })
    expect(await tree.owner('node.get', { id })).toMatchObject({
      card: { name: 'Teaching' },
      note: '',
      otherNames: []
    })
    await tree.owner('fact.add', { node: id, text: 'Two classes a week.', anyway: true })
    await tree.add('Workshops', 'Teaching')
    const merged = await tree.owner('node.merge', { id, into: tree.ids.Consultancy })
    const page = await tree.owner('node.get', { id })
    expect(page).toMatchObject({
      card: { name: 'Consultancy', children: 1 },
      otherNames: ['Teaching']
    })
    expect(page.facts).toHaveLength(1)
    await tree.owner('undo', { change: merged.change })
    const back = await tree.owner('node.get', { id })
    expect(back).toMatchObject({ card: { name: 'Teaching', children: 1 } })
    expect(back.facts).toHaveLength(1)
    const { hits } = await tree.owner('search', { q: 'classes week', typing: false })
    expect(hits[0].card.name).toBe('Teaching')
  })

  it('compares two versions', async () => {
    const { change } = await tree.owner('health')
    await tree.owner('node.move', { id: tree.ids.Teaching, parent: tree.ids.Product })
    await tree.add('Workshops', 'Teaching')
    const end = await tree.owner('node.retire', { id: tree.ids['1cal'] })
    const out = await tree.owner('version.compare', { from: change, to: end.change })
    expect(out.moved).toMatchObject([
      { name: 'Teaching', was: { name: 'Feasibility' }, now: { name: 'Product' } }
    ])
    expect(out.added).toMatchObject([{ name: 'Workshops' }])
    expect(out.retired).toMatchObject([{ name: '1cal' }])
  })
})

describe('facts', () => {
  it('keeps what was true with its dates', async () => {
    const node = tree.ids.Teaching
    const { fact } = await tree.owner('fact.add', { node, text: 'The fee is 5000.', anyway: true })
    const next = await tree.owner('fact.replace', { id: fact.id, text: 'The fee is 6000.' })
    const page = await tree.owner('node.get', { id: node })
    expect(page.facts.map((one: Row) => one.text)).toEqual(['The fee is 6000.'])
    const row = tree.engine.core.store.get('select * from fact where uid=?', fact.id)!
    expect(row.until_at).toBe(Date.parse(next.fact.from))
  })

  it('gives what no longer holds beside the page, without what was taken back', async () => {
    const id = tree.ids['1cal']
    const { fact } = await tree.owner('fact.add', { node: id, text: 'The fee is 5000.' })
    await tree.owner('fact.replace', { id: fact.id, text: 'The fee is 6000.' })
    const wrong = await tree.owner('fact.add', { node: id, text: 'It is painted green.' })
    await tree.owner('undo', { change: wrong.change })
    const page = await tree.owner('node.get', { id })
    expect(page.facts.map((one: Row) => one.text)).toEqual(['The fee is 6000.'])
    expect(page.ended).toMatchObject([{ text: 'The fee is 5000.', until: expect.any(String) }])
  })

  it('does not let older news replace what is known', async () => {
    const node = tree.ids.Teaching
    const { fact } = await tree.owner('fact.add', { node, text: 'The fee is 5000.', anyway: true })
    const source = { kind: 'file', at: '2020-01-01T00:00:00Z' }
    const old = await tree.owner('fact.replace', { id: fact.id, text: 'The fee is 3000.', source })
    expect(old.fact.until).toBe(fact.from)
    const page = await tree.owner('node.get', { id: node })
    expect(page.facts.map((one: Row) => one.text)).toEqual(['The fee is 5000.'])
  })

  it('checks before it adds', async () => {
    const node = tree.ids.Teaching
    const add = (text: string) => tree.owner('fact.add', { node, text })
    await add('Classes are held twice a week in the main office.')
    expect(await add('Classes held 2 times a week, main office')).toMatchObject({
      result: 'check',
      check: { verdict: 'same' }
    })
    expect(await add('Classes are held 3 times a week in the main office.')).toMatchObject({
      check: { verdict: 'contradiction' }
    })
    expect(await add('Classes are not held twice a week in the main office.')).toMatchObject({
      check: { verdict: 'contradiction' }
    })
    expect(await tree.owner('node.add', { name: 'feasability', parent: null })).toMatchObject({
      result: 'check',
      check: { verdict: 'unsure', found: [{ node: { name: 'Feasibility' } }] }
    })
    expect(await tree.owner('node.add', { name: 'Hiring', parent: null })).toMatchObject({
      result: 'added'
    })
  })
})

describe('nothing is lost', () => {
  it('is the same after a restart', async () => {
    const mine = await tree.owner('structure.create', { kind: 'changes' })
    await tree.owner('node.move', {
      structure: mine.id,
      id: tree.ids['1cal'],
      parent: tree.ids.Product
    })
    await tree.owner('node.retire', { id: tree.ids.Consultancy })
    const [main, own] = [await tree.outline(), await tree.outline(mine.id)]
    tree.restart()
    expect([await tree.outline(), await tree.outline(mine.id)]).toEqual([main, own])
  })

  it('leaves file and memory as before when a write fails half way', async () => {
    const before = await tree.outline()
    const { core } = tree.engine
    const count = () =>
      core.store.get('select (select count(*) from place) + (select count(*) from change) c')!.c
    const rows = count()
    expect(() =>
      core.change({ who: 'owner', how: 'screen' }, { what: 'test' }, () => {
        core.store.run('delete from place')
        core.memory.main.places.clear()
        throw new Error('power cut')
      })
    ).toThrow('power cut')
    expect(count()).toBe(rows)
    expect(await tree.outline()).toBe(before)
  })

  it('exports everything as plain Markdown and JSON', async () => {
    await tree.owner('node.edit', { id: tree.ids['1cal'], note: 'Software for studies.' })
    const { folder } = await tree.owner('export')
    const markdown = readFileSync(
      join(folder, 'markdown', readdirSync(join(folder, 'markdown'))[0]!),
      'utf8'
    )
    expect(markdown).toContain('Software for studies.')
    expect(
      readFileSync(join(folder, 'json', 'node.jsonl'), 'utf8')
        .trim()
        .split('\n')
    ).toHaveLength(7)
  })

  it('stores a file by its content and notices damage', async () => {
    const base64 = Buffer.from('Fees for the summer course').toString('base64')
    const put = { node: tree.ids.Teaching, name: 'fees.txt', type: 'text/plain', base64 }
    const { item } = await tree.owner('file.put', put)
    expect((await tree.owner('file.put', put)).item.id).toBe(item.id)
    expect((await tree.owner('file.read', { id: item.id })).base64).toBe(base64)
    const { hits } = await tree.owner('search', { q: 'summer course', typing: false })
    expect(hits[0]).toMatchObject({ in: 'file', card: { name: 'Teaching' } })
    const path = join(tree.folder, 'files', item.ref.id.slice(0, 2), item.ref.id)
    expect(existsSync(path)).toBe(true)
  })
})
