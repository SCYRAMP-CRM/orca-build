import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clean } from './clean.ts'
import { TestTree } from './engine-test-tree.ts'
import { read } from './figures.ts'
import { toCents } from './records.ts'
import type { Row } from './store.ts'

let tree: TestTree
beforeEach(async () => {
  tree = await new TestTree().scyramp()
})
afterEach(() => tree.end())

const today = new Date()
const day = (back: number): string => {
  const at = new Date(today.getFullYear(), today.getMonth() - back, 5, 12)
  return at.toISOString().slice(0, 10)
}
const payment = (id: string, kind: string, amount: string, back = 0, more = {}) => ({
  id,
  changed: null,
  json: {
    id,
    kind,
    amount,
    currency: 'INR',
    occurred_on: day(back),
    counterparty: `Shop ${id}`,
    ...more
  }
})
const put = (rows: object[], from = 'compare', type = 'transactions') =>
  tree.worker('entries.put', { source: 'crm', type, rows, from })
const row = (n: number, id: string, now: object, what = 'changed') => ({
  n,
  at: today.toISOString(),
  who: 'asha',
  type: 'transactions',
  id,
  what,
  was: null,
  now
})
const send = (rows: object[], lastN = 0) =>
  tree.worker('entries.log', { source: 'crm', rows, lastN })

describe('sums', () => {
  it('adds in hundredths and never by a model', async () => {
    await put([
      payment('1', 'in', '0.10'),
      payment('2', 'in', '0.20'),
      payment('3', 'out', '99.99'),
      payment('4', 'in', '1000', 1),
      payment('5', 'in', '7', 0, { is_disabled: true }),
      payment('6', 'in', '5', 0, { currency: 'USD' })
    ])
    const { kind, figures, asOf } = await tree.owner('ask', { q: 'transactions this month' })
    expect(kind).toBe('figures')
    expect(figures.rows).toEqual(
      expect.arrayContaining([
        { label: 'Received', value: 0.3, unit: 'INR', count: 2 },
        { label: 'Received', value: 5, unit: 'USD', count: 1 },
        { label: 'Paid', value: 99.99, unit: 'INR', count: 1 }
      ])
    )
    expect(figures.rows).toHaveLength(3)
    expect(Date.parse(asOf)).toBeGreaterThan(0)
    const spent = await tree.owner('ask', { q: 'how much did we spend last month' })
    expect(spent.text).toContain('nothing found')
  })

  it('reads money from its digits', () => {
    expect(['12', '12.3', '12.345', '-0.05', 'abc', null].map(toCents)).toEqual([
      1200,
      1230,
      1235,
      -5,
      null,
      null
    ])
  })

  it('understands times', () => {
    const at = new Date(2026, 11, 28)
    const span = (q: string) => read(q, at)?.query.span
    expect(span('payments last month')).toMatchObject({ from: '2026-11-01', to: '2026-11-30' })
    expect(span('expenses this financial year')).toMatchObject({
      from: '2026-04-01',
      to: '2027-03-31'
    })
    expect(span('invoices in March 2025')).toMatchObject({ from: '2025-03-01', to: '2025-03-31' })
    expect(span('transactions last week')).toMatchObject({ from: '2026-12-21', to: '2026-12-27' })
    expect(read('how does teaching earn money', at)).toBeNull()
  })

  it('keeps to one branch, and a saved question gives new figures when run again', async () => {
    await put([payment('1', 'in', '100'), payment('2', 'in', '40')])
    const ref = { kind: 'crm', id: '1', type: 'transactions' }
    await tree.worker('attach.add', { node: tree.ids.Teaching, section: 'crm', ref, title: 'x' })
    const of = await tree.owner('ask', { q: 'transactions this month for feasibility' })
    expect(of.figures.rows).toEqual([{ label: 'Received', value: 100, unit: 'INR', count: 1 }])
    const { card } = await tree.owner('saved.add', {
      name: 'Income',
      parent: null,
      question: 'income this month'
    })
    const run = async (refresh: boolean) =>
      (await tree.owner('saved.run', { node: card.id, refresh })).rows[0].value
    expect(await run(false)).toBe(140)
    await send([row(1, '2', { amount: '50' })])
    expect(await run(false)).toBe(140)
    expect(await run(true)).toBe(150)
  })
})

describe('the copy of the CRM', () => {
  it('takes log rows once, asks for what it does not have, and keeps the way back', async () => {
    await put([payment('1', 'in', '100')], 'first')
    const rows = [
      row(5, '1', { amount: '120', description: 'hidden' }),
      row(6, '9', { amount: '1' })
    ]
    expect(await send(rows, 6)).toEqual({
      applied: 2,
      need: [{ type: 'transactions', id: '9' }],
      compare: []
    })
    expect(await send(rows, 6)).toEqual({ applied: 0, need: [], compare: [] })
    const { rows: changes } = await tree.worker('entries.changes', { after: 0 })
    expect(changes).toMatchObject([
      { id: '1', field: 'amount', was: '100', now: '120', who: 'asha' }
    ])
    expect(await put([payment('1', 'in', '120')])).toMatchObject({ same: 1, changed: 0 })
    expect(await tree.worker('entries.state', { source: 'crm' })).toMatchObject({
      lastN: 6,
      counts: { transactions: 1 }
    })
  })

  it('asks for a long text and for a comparison when a table was emptied', async () => {
    await put([payment('1', 'in', '100')], 'first')
    const long = { long: true, length: 30_000, md5: 'x', start: 'Once' }
    const emptied = {
      ...row(3, '1', {}, 'removed'),
      id: null,
      was: { all_rows: true },
      type: 'notes'
    }
    expect(await send([row(2, '1', { description: long }), emptied], 3)).toEqual({
      applied: 2,
      need: [{ type: 'transactions', id: '1' }],
      compare: ['notes']
    })
  })

  it('takes all rows of a call or none', async () => {
    const bad = { ...row(2, '1', { amount: '5' }), type: 'DROP TABLE' }
    await expect(
      send([row(1, '1', payment('1', 'in', '5').json, 'added'), bad])
    ).rejects.toMatchObject({ code: 'bad_request' })
    expect((await tree.worker('entries.state', { source: 'crm' })).counts).toEqual({})
  })

  it('marks what is gone, and does not believe a list that takes nearly all away', async () => {
    await put(Array.from({ length: 60 }, (_, i) => payment(String(i), 'in', '1')))
    const ids = Array.from({ length: 59 }, (_, i) => String(i))
    const send = (list: string[]) =>
      tree.worker('entries.ids', { source: 'crm', type: 'transactions', ids: list })
    expect(await send([...ids, 'new'])).toEqual({ removed: 1, unknown: ['new'] })
    await expect(send([])).rejects.toMatchObject({ code: 'conflict' })
    const { figures } = await tree.owner('ask', { q: 'transactions this month' })
    expect(figures.rows[0].count).toBe(59)
  })

  it('marks a summary as out of date when a record behind it changes', async () => {
    await put([payment('1', 'in', '100')])
    await tree.worker('fact.add', {
      node: tree.ids.Teaching,
      text: 'One payment of 100 came in.',
      madeFrom: [{ type: 'transactions', id: '1' }],
      anyway: true
    })
    await send([row(1, '1', { amount: '120' })])
    expect((await tree.owner('node.get', { id: tree.ids.Teaching })).facts[0].old).toBe(true)
    const { jobs } = await tree.worker('work.next', { limit: 50 })
    expect(jobs.map((job: Row) => job.kind)).toContain('summary')
  })

  it('links a record by the ids in it, and asks the worker for the rest', async () => {
    const ref = { kind: 'crm', id: 'p1', type: 'projects' }
    await tree.worker('attach.add', {
      node: tree.ids.Consultancy,
      section: 'crm',
      ref,
      title: 'Pumps'
    })
    await put([payment('1', 'in', '100', 0, { project_id: 'p1' }), payment('2', 'in', '5')])
    const { items } = await tree.owner('node.section', { id: tree.ids.Consultancy, section: 'crm' })
    expect(items.map((item: Row) => item.ref.id).sort()).toEqual(['1', 'p1'])
    const { jobs } = await tree.worker('work.next')
    expect(jobs).toMatchObject([{ kind: 'link', entries: [{ type: 'transactions', id: '2' }] }])
    await tree.worker('work.done', { id: jobs[0].id })
    expect((await tree.worker('work.next')).jobs).toEqual([])
  })
})

describe('the worker', () => {
  it('makes a thing with a key once, renews a link and ends it', async () => {
    const add = { name: 'Pumps', parent: tree.ids.Consultancy, key: 'crm:projects:1', anyway: true }
    const first = await tree.worker('node.add', add)
    expect((await tree.worker('node.add', add)).card.id).toBe(first.card.id)
    expect(await tree.worker('node.byKey', { keys: ['crm:projects:1', 'none'] })).toEqual({
      found: [{ key: 'crm:projects:1', id: first.card.id }]
    })
    const ref = { kind: 'orca_item', id: '5' }
    const link = { node: first.card.id, section: 'tasks', ref, title: 'Do it', key: 'k' }
    await tree.worker('attach.add', { ...link, sub: 'Working' })
    await tree.worker('attach.add', { ...link, sub: 'Done' })
    const tasks = () => tree.owner('node.section', { id: first.card.id, section: 'tasks' })
    expect((await tasks()).items).toMatchObject([{ title: 'Do it', sub: 'Done' }])
    await tree.worker('attach.end', { key: 'k' })
    expect((await tasks()).total).toBe(0)
    await tree.worker('attach.add', { ...link, node: tree.ids.Teaching })
    expect(
      (await tree.owner('node.section', { id: tree.ids.Teaching, section: 'tasks' })).total
    ).toBe(1)
  })

  it('sends many calls as one write, where a bad one leaves nothing behind', async () => {
    const add = (name: string, parent: unknown) => ({
      method: 'node.add',
      params: { name, parent, anyway: true }
    })
    const { change } = await tree.owner('health')
    const calls = [
      add('A', null),
      add('B', 'n_none'),
      { method: 'export', params: {} },
      add('C', null)
    ]
    const { results } = await tree.worker('many', { calls })
    expect(results.map((one: Row) => one.data?.card.name ?? one.error.code)).toEqual([
      'A',
      'not_found',
      'bad_request',
      'C'
    ])
    expect((await tree.owner('health')).change).toBe(change + 1)
  })

  it('holds one daily limit and one short list', async () => {
    const use = { model: 'm', tokensIn: 0, tokensOut: 0 }
    expect(await tree.worker('work.use', use)).toEqual({ left: 400_000, stop: false })
    expect(await tree.worker('work.use', { ...use, tokensIn: 400_001 })).toEqual({
      left: 0,
      stop: true
    })
    const line = { text: 'Look', nodes: [tree.ids.Teaching], action: 'look' }
    for (let i = 0; i < 7; i++) {
      await tree.worker('notice.add', line)
    }
    await expect(tree.worker('notice.add', line)).rejects.toMatchObject({ code: 'bad_request' })
  })

  it('does not bring a refused idea again, and carries an accepted one out', async () => {
    const idea = (id: string, into: string) => ({
      kind: 'merge',
      text: 'Join them',
      why: 'Same thing',
      sure: 0.8,
      nodes: [id, into],
      payload: { id, into }
    })
    const { Teaching, Consultancy, Product } = tree.ids as Record<string, string>
    const { id } = await tree.worker('suggest.add', idea(Teaching!, Product!))
    await tree.owner('suggest.decide', { id, accept: false })
    expect(await tree.worker('suggest.add', idea(Teaching!, Product!))).toEqual({
      id: null,
      refusedBefore: true
    })
    const good = await tree.worker('suggest.add', idea(Teaching!, Consultancy!))
    await tree.owner('suggest.decide', { id: good.id, accept: true })
    expect((await tree.owner('node.get', { id: Teaching })).card.name).toBe('Consultancy')
  })
})

// Made-up secrets, joined here so that no scanner takes them for real ones.
const SECRETS = [
  ['password: ', 'Tiger#2291x'],
  ['our password is ', 'monsoon99!'],
  ['key ', `sk-ant-${'a1B2'.repeat(8)}`],
  ['', `ghp_${'Ab3'.repeat(12)}`],
  ['', `AKIA${'Z7'.repeat(8)}`],
  ['postgres://u:', 'hunter2hunter@host/db'],
  ['Bearer ', 'abcdef.ghijkl-mnopqr'],
  ['OTP is ', '482913'],
  ['https://x.test/f?token=', 'q1w2e3r4t5']
] as const

describe('secrets', () => {
  it.each(SECRETS)('takes out what follows "%s"', (label, secret) => {
    const kept = clean(`Start ${label}${secret} end`)
    expect(kept).not.toContain(secret.split('@')[0])
    expect(kept).toContain('Start')
    expect(kept).toContain('end')
  })

  it('leaves plain sentences alone', () => {
    const text =
      'The password is changed every month. Token prices rose. Invoice 2026-118 for 45,000.'
    expect(clean(text)).toBe(text)
  })

  it('never reach the file, whichever way they come in', async () => {
    const secret = 'Tiger#2291x'
    const said = `password: ${secret}`
    await tree.add(`Demo ${said}`, null, { note: said, facts: [said] })
    await tree.owner('node.edit', { id: tree.ids.Teaching, note: said, otherNames: [said] })
    await put([
      payment('1', 'in', '1', 0, { description: said, api_token: secret, extra: { deep: said } })
    ])
    await send([row(1, '1', { description: `${said} again` })])
    await tree.worker('attach.add', {
      node: tree.ids.Teaching,
      section: 'tasks',
      ref: { kind: 'orca_item', id: '1' },
      title: said,
      sub: said
    })
    await tree.owner('ask', { q: said })
    const { core } = tree.engine
    const tables = core.store.all(
      "select name from sqlite_master where type='table' and name not like 'doc_%'"
    )
    for (const { name } of tables) {
      expect(JSON.stringify(core.store.all(`select * from ${name}`)), name).not.toContain(secret)
    }
  })
})
