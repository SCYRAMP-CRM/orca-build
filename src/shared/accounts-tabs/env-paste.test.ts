import assert from 'node:assert/strict'
import { test } from 'vitest'
import { TAB_LIMITS } from './codebase-tabs'
import { ENV_PASTE_MAX_VARS, parseEnvText } from './env-paste'

test('KEY=VALUE lines, in the order they stand; blank lines and # lines are ignored; CRLF and a byte-order mark are fine', () => {
  const got = parseEnvText(
    '﻿# a comment\r\nONE=1\r\n\r\n   \r\nTWO = two words\r\n  # indented comment\r\nTHREE=3'
  )
  assert.deepEqual(got.vars, [
    { name: 'ONE', value: '1' },
    { name: 'TWO', value: 'two words' },
    { name: 'THREE', value: '3' }
  ])
  assert.deepEqual(got.skipped, [])
  assert.deepEqual(got.duplicates, [])
})

test('"export" is allowed; a value keeps its own = signs; an empty value is a value', () => {
  const got = parseEnvText(
    'export A=1\nexport   B = "x"\nURL=https://example.invalid/p?a=b&c=d\nEMPTY=\nEMPTY2=""'
  )
  assert.deepEqual(got.vars, [
    { name: 'A', value: '1' },
    { name: 'B', value: 'x' },
    { name: 'URL', value: 'https://example.invalid/p?a=b&c=d' },
    { name: 'EMPTY', value: '' },
    { name: 'EMPTY2', value: '' }
  ])
})

test('quotes: what is between them, # inside them is kept, what follows the closing quote is dropped; an unquoted value ends at " #"', () => {
  const got = parseEnvText(
    [
      'A="has # inside" # and a comment',
      "B='single # kept'",
      'C=plain # comment',
      'D=no#space',
      'E= # only a comment',
      'F="a \\"quoted\\" word"',
      'G="tail\\\\"'
    ].join('\n')
  )
  assert.deepEqual(got.vars, [
    { name: 'A', value: 'has # inside' },
    { name: 'B', value: 'single # kept' },
    { name: 'C', value: 'plain' },
    { name: 'D', value: 'no#space' },
    { name: 'E', value: '' },
    { name: 'F', value: 'a \\"quoted\\" word' },
    { name: 'G', value: 'tail\\\\' }
  ])
  assert.deepEqual(got.skipped, [])
})

test('nothing is unescaped: a backslash and an \\n stay exactly as typed', () => {
  const got = parseEnvText('KEY="-----BEGIN X-----\\nAAAA\\n-----END X-----"')
  assert.equal(got.vars[0].value, '-----BEGIN X-----\\nAAAA\\n-----END X-----')
})

test('a quoted value may run over several lines (a private key pasted as it is); the line after it is read as the next variable', () => {
  const got = parseEnvText(
    'BEFORE=1\nKEY="-----BEGIN X-----\nAAAA\nBBBB\n-----END X-----"\nAFTER=2'
  )
  assert.deepEqual(got.vars, [
    { name: 'BEFORE', value: '1' },
    { name: 'KEY', value: '-----BEGIN X-----\nAAAA\nBBBB\n-----END X-----' },
    { name: 'AFTER', value: '2' }
  ])
  assert.deepEqual(got.skipped, [])
})

test('a quote that is never closed is reported by its line number; the lines after it are still read on their own', () => {
  const got = parseEnvText('GOOD=1\nBAD="never closed\nNEXT=2')
  assert.deepEqual(got.vars, [
    { name: 'GOOD', value: '1' },
    { name: 'NEXT', value: '2' }
  ])
  assert.deepEqual(got.skipped, [{ line: 2, why: 'a quote that is never closed' }])
})

test('a line that is not NAME=VALUE is skipped with its number and a reason, never its text', () => {
  const SECRETISH = 'SYNTHETIC-line-text-41c9'
  const got = parseEnvText(`OK=1\n${SECRETISH}\n1BAD=x\n=novalue\nexport ONLY`)
  assert.deepEqual(got.vars, [{ name: 'OK', value: '1' }])
  assert.deepEqual(
    got.skipped.map((s) => s.line),
    [2, 3, 4, 5]
  )
  assert.equal(JSON.stringify(got.skipped).includes(SECRETISH), false)
})

test('a name given twice keeps the LAST value, in the place of the first, and is listed once as a duplicate', () => {
  const got = parseEnvText('A=1\nB=2\nA=3\nA=4')
  assert.deepEqual(got.vars, [
    { name: 'A', value: '4' },
    { name: 'B', value: '2' }
  ])
  assert.deepEqual(got.duplicates, ['A'])
})

test('limits: a value too long is skipped (by line, not by text); more than the most one paste may hold are left out and said so', () => {
  const long = parseEnvText(`BIG=${'x'.repeat(TAB_LIMITS.varValue + 1)}\nSMALL=1`)
  assert.deepEqual(long.vars, [{ name: 'SMALL', value: '1' }])
  assert.equal(long.skipped.length, 1)
  assert.equal(long.skipped[0].line, 1)
  const many = parseEnvText(
    Array.from({ length: ENV_PASTE_MAX_VARS + 3 }, (_, i) => `V${i}=1`).join('\n')
  )
  assert.equal(many.vars.length, ENV_PASTE_MAX_VARS)
  assert.equal(many.skipped.length, 3)
  assert.ok(many.skipped.every((s) => s.line === 0))
})

test('empty text gives nothing', () => {
  assert.deepEqual(parseEnvText(''), { vars: [], skipped: [], duplicates: [] })
  assert.deepEqual(parseEnvText('\n\n# only comments\n'), { vars: [], skipped: [], duplicates: [] })
})
