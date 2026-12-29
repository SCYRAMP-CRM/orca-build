import assert from 'node:assert/strict'
import { describe, test } from 'vitest'
import {
  TABLE_MIN_WIDTH,
  ariaSort,
  dateWords,
  layoutFor,
  nextSort,
  sortRows
} from './accounts-table'

describe('sorting', () => {
  const rows = [
    { n: 'b10', v: 2 },
    { n: 'A2', v: null },
    { n: 'a1', v: 1 },
    { n: 'b9', v: 2 },
    { n: 'c', v: undefined },
    { n: '', v: 3 }
  ]
  test("text is compared by the reader's language, case ignored, numbers inside text in order; empty values always last", () => {
    assert.deepEqual(
      sortRows(rows, (r) => r.n, 'asc').map((r) => r.n),
      ['a1', 'A2', 'b9', 'b10', 'c', '']
    )
    assert.deepEqual(
      sortRows(rows, (r) => r.n, 'desc').map((r) => r.n),
      ['c', 'b10', 'b9', 'A2', 'a1', '']
    )
  })
  test('numbers and yes/no sort as numbers; nothing in the column goes last either way; equal rows keep their order', () => {
    assert.deepEqual(
      sortRows(rows, (r) => r.v, 'asc').map((r) => r.n),
      ['a1', 'b10', 'b9', '', 'A2', 'c']
    )
    assert.deepEqual(
      sortRows(rows, (r) => r.v, 'desc').map((r) => r.n),
      ['', 'b10', 'b9', 'a1', 'A2', 'c']
    )
    assert.deepEqual(
      sortRows(
        [
          { k: 1, d: true },
          { k: 2, d: false },
          { k: 3, d: true }
        ],
        (r) => r.d,
        'asc'
      ).map((r) => r.k),
      [2, 1, 3]
    )
  })
  test('the rows are not touched (a copy comes back)', () => {
    const before = rows.map((r) => r.n)
    sortRows(rows, (r) => r.n, 'desc')
    assert.deepEqual(
      rows.map((r) => r.n),
      before
    )
  })
  test('a click on a header: the same column flips, another starts ascending; aria-sort says which', () => {
    assert.deepEqual(nextSort({ key: 'address', dir: 'asc' }, 'address'), {
      key: 'address',
      dir: 'desc'
    })
    assert.deepEqual(nextSort({ key: 'address', dir: 'desc' }, 'address'), {
      key: 'address',
      dir: 'asc'
    })
    assert.deepEqual(nextSort({ key: 'address', dir: 'desc' }, 'phone'), {
      key: 'phone',
      dir: 'asc'
    })
    assert.equal(ariaSort({ key: 'a', dir: 'asc' }, 'a'), 'ascending')
    assert.equal(ariaSort({ key: 'a', dir: 'desc' }, 'a'), 'descending')
    assert.equal(ariaSort({ key: 'a', dir: 'desc' }, 'b'), 'none')
  })
})

describe('layout and dates', () => {
  test('cards on a phone, a table from 720 px of area (an unfolded Fold and wider), decided by width only', () => {
    assert.equal(TABLE_MIN_WIDTH, 720)
    for (const [w, l] of [
      [0, 'cards'],
      [360, 'cards'],
      [390, 'cards'],
      [719, 'cards'],
      [720, 'table'],
      [840, 'table'],
      [1100, 'table'],
      [1920, 'table']
    ] as const)
      assert.equal(layoutFor(w), l, String(w))
  })
  test('the date as the page writes it: day, month, year, in UTC; a dash for nothing or nonsense', () => {
    assert.equal(dateWords('2026-11-11T23:59:59.000Z'), '11 Nov 2026')
    assert.equal(dateWords('2026-01-01T00:00:00.000Z'), '1 Jan 2026')
    assert.equal(dateWords(null), '—')
    assert.equal(dateWords(undefined), '—')
    assert.equal(dateWords('not a date'), '—')
  })
})
