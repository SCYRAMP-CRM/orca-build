import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, test } from 'vitest'
import { type Running, serve } from '../../knowledge-engine/server.ts'
import { connectEngine } from '../engine-client.ts'
import { readMain, type Spot } from '../outline.ts'
import { type Reader, runOnce, type RunSettings } from '../run.ts'
import { putEntries } from '../sources/keep.ts'
import { readSettings } from '../settings.ts'
import { WorkerState } from '../state.ts'
import { type Claude, type Engine, type Entry, type Loose, StopForNow } from '../types.ts'
import { madeUpOrca } from './made-up-orca.ts'
import { madeUpRecords } from './made-up.ts'
import { standInClaude } from './stand-in-claude.ts'

const home = mkdtempSync(join(tmpdir(), 'knowledge-run-'))
const settings: RunSettings = {
  rootName: 'Scyramp',
  start: [
    ['Consultancy', 'Feasibility'],
    ['Teaching', 'Feasibility']
  ],
  orcaData: join(home, 'orca'),
  stopAtWeekPercent: 80,
  dailyTokens: { firstNights: 3, first: 400_000, later: 100_000 },
  chatDays: 7,
  chatsANight: 50
}
let running: Running
let engine: Engine
let state: WorkerState
let records: Entry[]
const claude = standInClaude(19_500)
const reader: Reader = (at, to, numbers) => putEntries(at, to, records, 'compare', numbers)
const owner = async (method: string, params: Record<string, unknown>): Promise<Loose> => {
  const token = readFileSync(join(home, 'tree', 'owner.token'), 'utf8').trim()
  const answer = await fetch(`http://127.0.0.1:${running.port}/v1/${method}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(params)
  })
  const body = (await answer.json()) as { ok: boolean; data: unknown; error?: { message: string } }
  assert.ok(body.ok, `${method}: ${body.error?.message}`)
  return body.data
}
const named = (spots: Map<string, Spot>, name: string): Spot =>
  [...spots.values()].find((spot) => spot.name === name)!

beforeAll(async () => {
  madeUpOrca(join(home, 'orca'))
  records = madeUpRecords()
  running = await serve(join(home, 'tree'), 0)
  engine = connectEngine(join(home, 'tree'))
  state = new WorkerState(join(home, 'tree', 'worker'))
})
afterAll(async () => {
  state.close()
  await running.close()
  rmSync(home, { recursive: true, force: true })
})

test('the first night makes a tree a person can read, as one version', async () => {
  const { numbers, stopped, version } = await runOnce(
    { engine, claude, state, read: reader, settings },
    'night'
  )
  assert.equal(stopped, null)
  assert.ok(version)
  assert.equal(numbers.nodesRefused ?? 0, 0)
  assert.equal(numbers.factsRefused ?? 0, 0)
  const spots = await readMain(engine)
  const children = (name: string): string[] =>
    [...spots.values()]
      .filter((spot) => spot.parent === named(spots, name).id)
      .map((spot) => spot.name)
  assert.ok(
    children('Projects').length >= 3 && children('Projects').length <= 14,
    children('Projects').join()
  )
  assert.ok(children('Feasibility').includes('1cal'))
  assert.ok(children('Orca').includes('Voice'))
  for (const spot of spots.values()) {
    const own = [...spots.values()].filter(
      (entry) => entry.parent === spot.id && entry.rel !== 'step'
    )
    assert.ok(own.length <= 14, `${spot.name} has ${own.length}`)
    assert.ok(
      !(spot.kind === 'group' && spot.depth > 1 && own.length === 1),
      `${spot.name} has a single child`
    )
  }
  const versions = await owner('version.list', { structure: 'main' })
  assert.ok(versions.versions[0].why.length > 10)
})

test('nothing secret reached the model or the tree', async () => {
  const everything =
    claude.prompts.join('\n') +
    readFileSync(join(home, 'tree', 'tree.db')).toString('latin1') +
    readFileSync(join(home, 'tree', 'worker', 'worker.db')).toString('latin1')
  for (const secret of ['Monsoon#77', 'Lotus@2026', 'must never be read']) {
    assert.ok(!everything.includes(secret), secret)
  }
})

test('the same night again changes nothing and asks nothing it knows', async () => {
  const before = await readMain(engine)
  const asked = claude.prompts.length
  const { numbers } = await runOnce({ engine, claude, state, read: reader, settings }, 'night')
  assert.ok(claude.prompts.length - asked <= 1)
  assert.deepEqual(
    [
      numbers.nodesAdded ?? 0,
      numbers.links,
      numbers.piecesRead ?? 0,
      numbers.tasksPlaced ?? 0,
      numbers.moved ?? 0
    ],
    [0, 0, 0, 0, 0]
  )
  assert.deepEqual(await readMain(engine), before)
})

test('a changed, an added and a removed record are followed, and a node a person moved stays', async () => {
  let spots = await readMain(engine)
  const mine = named(spots, '1cal')
  await owner('node.move', { structure: 'main', id: mine.id, parent: named(spots, 'Product').id })
  records = records.filter((entry) => !(entry.type === 'projects' && entry.id === 'p5'))
  records = records.map((entry) =>
    entry.type === 'services' && entry.id === 's2'
      ? {
          ...entry,
          changed: '2026-12-29T00:00:00.000Z',
          record: { ...entry.record, name: 'Property valuation' }
        }
      : entry
  )
  records.push({
    type: 'services',
    id: 's9',
    changed: '2026-12-29T00:00:00.000Z',
    record: { id: 's9', name: 'Interior design', is_disabled: false }
  })
  const { numbers } = await runOnce({ engine, claude, state, read: reader, settings }, 'night')
  spots = await readMain(engine)
  assert.equal(spots.get(mine.id)!.parent, named(spots, 'Product').id)
  assert.equal(numbers.renamed, 1)
  assert.ok(named(spots, 'Property valuation'))
  assert.equal(named(spots, 'Interior design').parent, named(spots, 'Services').id)
  assert.equal(numbers.removed, 1)
  const { stopped } = await runOnce({ engine, claude, state, read: reader, settings }, 'light')
  assert.equal(stopped, null)
})

test('a fact from a chat is only for the owner and keeps its pointer', async () => {
  const spots = await readMain(engine)
  const page = await owner('node.get', { structure: 'main', id: named(spots, 'Scyramp').id })
  const fact = page.facts.find((entry: { text: string }) => entry.text.includes('95,000'))
  assert.equal(fact.source.kind, 'chat')
  assert.match(fact.source.ref, /^chat-1#/)
  assert.ok(fact.sure <= 0.6)
})

test('at the limit the run stops asking, keeps what it has and goes on the next time', async () => {
  const other = new WorkerState(':memory:')
  let calls = 0
  const tired: Claude = {
    room: 19_500,
    models: claude.models,
    ask: (request) => {
      calls += 1
      if (calls > 2) {
        throw new StopForNow('The Claude subscription allowance is used up.')
      }
      return claude.ask(request)
    },
    end: async () => {}
  }
  const first = await runOnce(
    { engine, claude: tired, state: other, read: reader, settings },
    'night'
  )
  assert.match(first.stopped!, /used up/)
  assert.equal(calls, 3)
  const second = await runOnce({ engine, claude, state: other, read: reader, settings }, 'night')
  assert.equal(second.stopped, null)
  other.close()
})

test('a high week figure stops the run', async () => {
  const other = new WorkerState(':memory:')
  const busy: Claude = {
    room: 19_500,
    models: claude.models,
    ask: async (request) => ({ ...(await claude.ask(request)), weekPercent: 91 }),
    end: async () => {}
  }
  const { stopped, numbers } = await runOnce(
    { engine, claude: busy, state: other, read: reader, settings },
    'night'
  )
  assert.match(stopped!, /91 percent/)
  assert.equal(numbers.claudeCalls, 1)
  other.close()
})

test('without the owner’s yes no chat is read', async () => {
  assert.equal(readSettings(join(home, 'nowhere')).chatsANight, 0)
  const from = claude.prompts.length
  const fresh = new WorkerState(join(home, 'fresh'))
  const { numbers } = await runOnce(
    { engine, claude, state: fresh, read: reader, settings: { ...settings, chatsANight: 0 } },
    'light'
  )
  fresh.close()
  assert.equal(numbers.chatTurns, undefined)
  assert.ok(claude.prompts.length > from)
  assert.ok(!claude.prompts.slice(from).join('\n').includes('\nOwner: '))
})
