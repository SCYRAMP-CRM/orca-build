import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, test } from 'vitest'
import { type Running, serve } from '../../knowledge-engine/server.ts'
import { putIds, putPage } from '../sources/keep.ts'
import { connectEngine } from '../engine-client.ts'
import { allowAgain, askToStop, log, onlyOne, stopWanted } from '../guard.ts'
import { isNight, nightOf } from '../settings.ts'
import { WorkerState } from '../state.ts'
import type { Engine } from '../types.ts'

const home = mkdtempSync(join(tmpdir(), 'knowledge-reading-'))
let running: Running
let engine: Engine
beforeAll(async () => {
  running = await serve(join(home, 'tree'), 0)
  engine = connectEngine(join(home, 'tree'))
})
afterAll(async () => {
  await running.close()
  rmSync(home, { recursive: true, force: true })
})

test('an empty answer to the check never empties the tree', async () => {
  const state = new WorkerState(':memory:')
  state.setMark('crm:fill', 'done')
  const known = Array.from({ length: 28 }, (_, i) => ({
    type: 'projects',
    id: `p${i + 4}`,
    changed: null,
    record: { name: `Site ${i}` }
  }))
  await putPage(state, engine, 'projects', known, 'first', {})
  await assert.rejects(putIds(state, engine, 'projects', [], {}))
  assert.equal(state.ids('projects').length, 28)
  state.close()
})

test('one worker for one tree; the mark of a dead one is taken over', () => {
  const release = onlyOne(home)
  assert.ok(release)
  writeFileSync(join(home, 'worker', 'running'), String(process.ppid))
  assert.equal(onlyOne(home), null)
  writeFileSync(join(home, 'worker', 'running'), '999999')
  onlyOne(home)!()
  assert.ok(!existsSync(join(home, 'worker', 'running')))
})

test('stop and go, and a log of numbers', () => {
  assert.equal(stopWanted(home), false)
  askToStop(home)
  assert.equal(stopWanted(home), true)
  allowAgain(home)
  assert.equal(stopWanted(home), false)
  log(home, 'night done', { nodesAdded: 3 })
  assert.match(readFileSync(join(home, 'worker', 'log.txt'), 'utf8'), /night done nodesAdded=3\n$/)
})

test('the night’s hours, also across midnight, belong to one night', () => {
  const hours = { at: '23:30', until: '06:00' }
  const at = (text: string): Date => new Date(`2026-12-${text}:00`)
  assert.deepEqual(
    ['28T23:29', '28T23:30', '29T05:59', '29T06:00'].map((text) => isNight(hours, at(text))),
    [false, true, true, false]
  )
  assert.equal(nightOf(hours, at('28T23:45')), nightOf(hours, at('29T03:00')))
  assert.notEqual(nightOf(hours, at('28T22:00')), nightOf(hours, at('28T23:45')))
})
