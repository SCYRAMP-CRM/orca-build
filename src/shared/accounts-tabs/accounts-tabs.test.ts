import assert from 'node:assert/strict'
import { test } from 'vitest'
import { tabAfterKey, tabFromParam } from './accounts-tabs'

const IDS = ['email', 'two', 'three'] as const

test('the tab an address asks for, else the first (the default)', () => {
  assert.equal(tabFromParam(IDS, 'two'), 'two')
  assert.equal(tabFromParam(IDS, null), 'email')
  assert.equal(tabFromParam(IDS, ''), 'email')
  assert.equal(tabFromParam(IDS, 'nope'), 'email')
  assert.equal(
    tabFromParam(IDS, 'Email'),
    'email',
    'ids are exact: a different spelling is the default'
  )
  assert.equal(tabFromParam(['email'], 'zzz'), 'email')
})

test("keys on the tab strip: arrows go round, Home and End to the ends, anything else is not the strip's", () => {
  assert.equal(tabAfterKey(IDS, 'email', 'ArrowRight'), 'two')
  assert.equal(tabAfterKey(IDS, 'three', 'ArrowRight'), 'email', 'round the end')
  assert.equal(tabAfterKey(IDS, 'email', 'ArrowLeft'), 'three', 'round the start')
  assert.equal(tabAfterKey(IDS, 'two', 'ArrowDown'), 'three')
  assert.equal(tabAfterKey(IDS, 'two', 'ArrowUp'), 'email')
  assert.equal(tabAfterKey(IDS, 'two', 'Home'), 'email')
  assert.equal(tabAfterKey(IDS, 'two', 'End'), 'three')
  for (const k of ['Enter', 'Tab', ' ', 'a', 'Escape'])
    assert.equal(tabAfterKey(IDS, 'two', k), null, k)
  assert.equal(tabAfterKey(['email'], 'email', 'ArrowRight'), 'email', 'one tab: stays')
  assert.equal(tabAfterKey(IDS, 'gone', 'ArrowRight'), null)
  assert.equal(tabAfterKey([], 'email', 'Home'), null)
})
