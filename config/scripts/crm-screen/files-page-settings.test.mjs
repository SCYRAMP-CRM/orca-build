import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'vitest'

test('the settings command turns the two switches on and off, and saving never outlives the page', () => {
  const dir = mkdtempSync(join(tmpdir(), 'files-cli-'))
  const run = (...args) =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL('./files-page-settings.mjs', import.meta.url)), '--dir', dir, ...args],
      {
        encoding: 'utf8'
      }
    ).trim()
  try {
    assert.equal(run('--status'), 'Files page: off; saving: off')
    assert.equal(run('--show', 'on'), 'Files page: shown; saving: off')
    assert.equal(run('--saving', 'on'), 'Files page: shown; saving: allowed')
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'files-page.json'), 'utf8')), {
      show: true,
      allowSaving: true
    })
    assert.equal(run('--show', 'off'), 'Files page: off; saving: off')
    assert.equal(run('--saving', 'on'), 'Files page: off; saving: off')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
