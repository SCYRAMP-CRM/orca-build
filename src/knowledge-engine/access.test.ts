import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TestTree } from './engine-test-tree.ts'
import type { Row } from './store.ts'

let tree: TestTree
let asha: ReturnType<TestTree['person']>
beforeEach(async () => {
  tree = await new TestTree().scyramp()
  asha = tree.person('asha')
  await tree.owner('fact.add', {
    node: tree.ids.Teaching,
    text: 'Zebra classes pay 5000.',
    anyway: true
  })
  await tree.owner('fact.add', {
    node: tree.ids.Product,
    text: 'Zebra margin is 40 percent.',
    anyway: true
  })
  await tree.owner('access.grant', { who: 'crm:asha', node: tree.ids.Feasibility, right: 'view' })
})
afterEach(() => tree.end())

const missing = { code: 'not_found' }
const refused = { code: 'forbidden' }

describe('a person sees a node and what is below it, and nothing else', () => {
  it('starts at the node that was shared, without a word of what is above', async () => {
    expect(await tree.outline('main', asha)).toBe('Feasibility\n  Consultancy\n  Teaching\n  1cal')
    const page = await asha('node.get', { id: tree.ids.Teaching })
    expect(page.path.map((step: Row) => step.name)).toEqual(['Feasibility', 'Teaching'])
    expect(JSON.stringify(page)).not.toMatch(/Services|Scyramp|Product/)
  })

  it('answers the same for a hidden node and one that does not exist', async () => {
    const calls: [string, object][] = [
      ['node.get', {}],
      ['tree.path', {}],
      ['tree.reveal', {}],
      ['tree.open', {}],
      ['node.section', { section: 'files' }]
    ]
    for (const [method, more] of calls) {
      const errors = await Promise.all(
        [tree.ids.Product, 'n_none'].map((id) =>
          asha(method, { id, node: id, ...more }).then(
            () => 'answered',
            (error: Error) => error.message
          )
        )
      )
      expect(errors[0], method).toBe(errors[1])
      expect(errors[0]).not.toBe('answered')
    }
  })

  it('does not leak through search, answers, counts, links, changes or versions', async () => {
    await tree.owner('link.add', { a: tree.ids.Teaching, b: tree.ids.Product, kind: 'related' })
    const { hits } = await asha('search', { q: 'zebra', typing: true })
    expect(hits.map((hit: Row) => hit.card.name)).toEqual(['Teaching'])
    const answer = await asha('ask', { q: 'what is the zebra margin' })
    expect(answer.kind).toBe('not_in_tree')
    // Random ids and times can hold a 40 of their own.
    const said = JSON.stringify(answer).replaceAll(/"(n_\w+|\d{4}-[^"]+Z)"/g, '""')
    expect(said).not.toMatch(/40|Product/)
    expect((await asha('node.get', { id: tree.ids.Teaching })).links).toEqual([])
    const { change } = await tree.owner('node.move', { id: tree.ids.Product, parent: null })
    expect((await asha('changes.after', { change: change - 1 })).nodes).toEqual([])
    const compared = await asha('version.compare', { from: 0, to: change })
    expect(JSON.stringify(compared)).not.toMatch(/Services|Scyramp|Product/)
    const { structures } = await asha('structure.list')
    expect(structures).toMatchObject([{ placed: 4 }])
    expect(
      (await asha('check', { text: 'Zebra margin is 40 percent of all' })).found.map(
        (f: Row) => f.node.name
      )
    ).not.toContain('Product')
  })

  it('stops at a private node below a shared one', async () => {
    await tree.owner('node.edit', { id: tree.ids.Teaching, private: true })
    await tree.add('Salaries', 'Teaching')
    expect(await tree.outline('main', asha)).toBe('Feasibility\n  Consultancy\n  1cal')
    await expect(asha('node.get', { id: tree.ids.Salaries })).rejects.toMatchObject(missing)
    expect((await asha('search', { q: 'zebra', typing: false })).hits).toEqual([])
    await expect(tree.owner('node.retire', { id: tree.ids.Teaching })).rejects.toMatchObject({
      code: 'conflict'
    })
  })

  it('keeps private facts, chats and CRM entries for the owner', async () => {
    const node = tree.ids.Teaching
    await tree.owner('fact.add', {
      node,
      text: 'Said in a chat: quokka.',
      private: true,
      anyway: true
    })
    const chat = { kind: 'chat', ref: 'session-9', title: 'Talk about money' }
    await tree.owner('fact.add', { node, text: 'Open on Sundays.', source: chat, anyway: true })
    const crm = { kind: 'crm', id: '7', type: 'transactions' }
    await tree.owner('attach.add', { node, section: 'crm', ref: crm, title: 'Quokka payment' })
    const page = await asha('node.get', { id: node })
    expect(JSON.stringify(page)).not.toMatch(/quokka|session-9|Talk about money/i)
    expect(page.sections.find((one: Row) => one.section === 'crm').count).toBe(0)
    expect(JSON.stringify(await asha('search', { q: 'quokka', typing: false }))).not.toMatch(
      /quokka/i
    )
    expect(await tree.owner('search', { q: 'quokka', typing: false })).toMatchObject({
      hits: [{ card: { name: 'Teaching' } }]
    })
    await expect(asha('saved.run', { node })).rejects.toMatchObject(missing)
  })

  it('separates looking, adding and changing', async () => {
    const id = tree.ids.Teaching
    await expect(asha('node.edit', { id, name: 'x' })).rejects.toMatchObject(refused)
    await expect(asha('fact.add', { node: id, text: 'x y z' })).rejects.toMatchObject(refused)
    await tree.owner('access.grant', { who: 'crm:asha', node: tree.ids.Feasibility, right: 'add' })
    expect((await asha('node.add', { name: 'Hiring', parent: id, anyway: true })).result).toBe(
      'added'
    )
    await expect(asha('node.edit', { id, name: 'x' })).rejects.toMatchObject(refused)
    await tree.owner('access.grant', { who: 'crm:asha', node: tree.ids.Feasibility, right: 'edit' })
    expect((await asha('node.edit', { id, note: 'mine' })).card.name).toBe('Teaching')
    await expect(asha('node.edit', { id, private: false })).rejects.toMatchObject(refused)
    await tree.owner('access.revoke', { who: 'crm:asha', node: tree.ids.Feasibility })
    await expect(asha('node.get', { id })).rejects.toMatchObject(missing)
    tree.restart()
    await expect(tree.person('asha')('node.get', { id })).rejects.toMatchObject(missing)
  })

  it('is not widened by an own structure, and nobody opens the structure of another', async () => {
    const mine = await asha('structure.create', { kind: 'changes' })
    const move = { structure: mine.id, id: tree.ids.Teaching, parent: tree.ids.Product }
    await expect(asha('node.move', move)).rejects.toMatchObject(missing)
    await expect(tree.owner('tree.open', { structure: mine.id })).rejects.toMatchObject(missing)
    await tree.owner('access.revoke', { who: 'crm:asha', node: tree.ids.Feasibility })
    expect(await tree.outline(mine.id, asha)).toBe('')
  })

  it('lets nobody but the owner make a move in Main that changes who can see', async () => {
    await tree.owner('access.grant', { who: 'crm:asha', node: tree.ids.Product, right: 'edit' })
    await tree.owner('access.grant', { who: 'crm:asha', node: tree.ids.Feasibility, right: 'edit' })
    await tree.owner('access.grant', { who: 'crm:ben', node: tree.ids.Product, right: 'view' })
    const move = { id: tree.ids.Teaching, parent: tree.ids.Product }
    await expect(asha('node.move', move)).rejects.toMatchObject(refused)
    const { refused: list } = await tree.worker('main.apply', { title: 'Tidy', moves: [move] })
    expect(list).toHaveLength(1)
    expect(await tree.outline()).toContain('Feasibility\n      Consultancy\n      Teaching')
  })
})

describe('what the overnight worker may not do', () => {
  it('cannot reach structures of people, rights, or what a person wrote', async () => {
    const mine = await tree.owner('structure.create', { kind: 'changes' })
    const { fact } = await tree.owner('fact.add', {
      node: tree.ids['1cal'],
      text: 'Made in 2024.',
      anyway: true
    })
    const calls: [string, object][] = [
      ['node.move', { structure: mine.id, id: tree.ids['1cal'], parent: null }],
      ['node.move', { id: tree.ids['1cal'], parent: null }],
      ['access.grant', { who: 'crm:x', node: tree.ids['1cal'], right: 'edit' }],
      ['suggest.decide', { id: 'g', accept: true }],
      ['fact.end', { id: fact.id }],
      ['node.retire', { id: tree.ids['1cal'] }],
      ['node.merge', { id: tree.ids['1cal'], into: tree.ids.Teaching }],
      ['version.back', { node: null, to: 1 }],
      ['export', {}]
    ]
    for (const [method, params] of calls) {
      await expect(tree.worker(method, params as Row), method).rejects.toMatchObject(refused)
    }
    await expect(asha('entries.put', {})).rejects.toMatchObject(refused)
    await expect(asha('suggest.list')).rejects.toMatchObject(refused)
  })

  it('leaves a node where a person moved it, and one press takes its night back', async () => {
    await tree.owner('node.move', { id: tree.ids['1cal'], parent: tree.ids.Product })
    const before = await tree.outline()
    const night = await tree.worker('main.apply', {
      title: 'Put money things together',
      why: 'They are asked for together.',
      groups: [{ key: 'g1', name: 'Earning', parent: tree.ids.Feasibility }],
      moves: [
        { id: tree.ids.Teaching, parent: 'g1' },
        { id: tree.ids['1cal'], parent: 'g1' }
      ],
      renames: [{ id: tree.ids.Consultancy, name: 'Consulting' }]
    })
    expect(night.refused).toEqual([{ id: tree.ids['1cal'], why: 'placed by a person' }])
    expect(await tree.outline()).toContain('Consulting')
    const { versions } = await tree.owner('version.list')
    expect(versions).toMatchObject([{ title: 'Put money things together', by: 'ai', moved: 3 }])
    await tree.owner('undo', { change: night.change })
    expect(await tree.outline()).toBe(before)
  })
})
