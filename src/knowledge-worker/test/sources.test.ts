import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, test } from 'vitest'
import { makePlan } from '../rules/plan.ts'
import { listChats, readChat, readItems } from '../sources/orca-store.ts'
import { chatUnit } from '../sources/units.ts'
import { madeUpOrca } from './made-up-orca.ts'
import { madeUpRecords } from './made-up.ts'

const folder = mkdtempSync(join(tmpdir(), 'knowledge-sources-'))
madeUpOrca(folder)
afterAll(() => rmSync(folder, { recursive: true, force: true }))

test('only the owner’s own words are read, with the last answer, and a chat of someone else is not there', () => {
  const chats = listChats(folder, 0)
  assert.deepEqual(chats.map((chat) => chat.id).sort(), ['chat-1', 'chat-2'])
  const turns = chats.flatMap((chat) => readChat(folder, chat, -1).turns)
  assert.equal(turns.length, 4)
  assert.ok(!turns.some((turn) => turn.owner.includes('Agent mail')))
  const units = turns.map(chatUnit).filter((unit) => unit !== null)
  assert.equal(units.length, 3)
  assert.ok(!JSON.stringify(units).includes('Monsoon'))
  assert.ok(units.every((unit) => unit.private && unit.source.ref.startsWith('chat-')))
})

test('the next night reads on from the last position', () => {
  const chat = listChats(folder, 0).find((entry) => entry.id === 'chat-1')!
  const first = readChat(folder, chat, -1)
  assert.equal(readChat(folder, chat, first.last).turns.length, 0)
  assert.equal(readItems(folder, 14).length, 1)
})

test('Orca can write while the worker reads, and the file is not changed by reading', () => {
  const file = join(folder, 'agent-session-domain.db')
  const before = statSync(file).mtimeMs
  const live = new DatabaseSync(file)
  live.exec('begin immediate')
  const chats = listChats(folder, 0)
  live.exec("insert into journal_chat_state values('new','e',1)")
  readChat(folder, chats[0]!, -1)
  live.exec('rollback')
  live.close()
  assert.equal(statSync(file).mtimeMs, before)
})

test('records become a plan with every node under a known one, twice the same', () => {
  const plan = makePlan(madeUpRecords(), { rootName: 'Scyramp', start: [] })
  const keys = new Set(plan.nodes.map((node) => node.key))
  assert.equal(keys.size, plan.nodes.length)
  assert.ok(plan.nodes.every((node) => node.parent === null || keys.has(node.parent)))
  assert.ok(plan.links.every((link) => keys.has(link.node)))
  assert.deepEqual(makePlan(madeUpRecords(), { rootName: 'Scyramp', start: [] }), plan)
  const under = (parent: string): string[] =>
    plan.nodes.filter((node) => node.parent === parent).map((node) => node.name)
  assert.deepEqual(under('root'), [
    'Services',
    'Product',
    'Projects',
    'People',
    'Companies',
    'Money',
    'Goals and tasks'
  ])
  assert.deepEqual(under('crm:services:s0'), [
    'Who does what',
    'Sunrise Developers Hadapsar Valuation',
    'Projects, active',
    'Projects, completed',
    'Projects, not active'
  ])
  assert.deepEqual(under('parts:s0'), ['Consultancy', 'Teaching'])
  assert.deepEqual(
    plan.nodes.filter((node) => node.rel === 'step').map((node) => node.name)[0],
    'Finding the location'
  )
  assert.ok(!plan.links.some((link) => link.title.endsWith('.jsonl')))
  assert.ok(
    plan.links.some((link) => link.ref.type === 'file_groups' && link.sub === 'Folder, 2 files')
  )
  // What no record and no name places stays in sight; only the open ones are asked about.
  assert.equal(plan.looseTasks.length, 5)
  assert.equal(plan.links.filter((link) => link.node.startsWith('goals:')).length, 6)
})
