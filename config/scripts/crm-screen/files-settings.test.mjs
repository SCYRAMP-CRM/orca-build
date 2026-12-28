import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'vitest'
import { createSettingsReader, parseSettings, SETTINGS_FILE } from './files-settings.mjs'

test('Both switches are off without a file, and a bad file turns both off and says why', () => {
  const dir = mkdtempSync(join(tmpdir(), 'files-set-'))
  let clock = 0
  try {
    const read = createSettingsReader(dir, () => clock)
    assert.deepEqual([read().show, read().saving], [false, false])
    writeFileSync(join(dir, SETTINGS_FILE), '{"show":true,"allowSaving":true}')
    clock += 10_000
    assert.deepEqual([read().show, read().saving], [true, true])
    writeFileSync(join(dir, SETTINGS_FILE), '{"show":true,"allowSaving":"yes"}')
    clock += 10_000
    assert.deepEqual([read().show, read().saving, read().state], [false, false, 'bad'])
    assert.match(read().problem, /both switches are off/i)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  assert.deepEqual(createSettingsReader(undefined)(), {
    show: false,
    saving: false,
    state: 'off',
    problem: null
  })
})

test('Only the two known true/false values are accepted; saving needs the page shown', () => {
  assert.equal(parseSettings('{"show":true}').saving, false)
  assert.equal(parseSettings('{"show":false,"allowSaving":true}').saving, false)
  assert.equal(parseSettings('{"show":true,"allowSaving":true}').saving, true)
  for (const text of [
    '',
    '[]',
    'null',
    '{"show":1}',
    '{"show":true,"extra":1}',
    '{"allowSaving":null}'
  ]) {
    const result = parseSettings(text)
    assert.deepEqual([result.show, result.saving, result.state], [false, false, 'bad'])
  }
})
