#!/usr/bin/env node
// Turns the Files page's two owner switches on or off in a profile folder, or says what they are now.
//   node files-page-settings.mjs --dir <profile folder> [--show on|off] [--saving on|off] [--status]
// Both are off until turned on; saving needs the page shown. Takes effect within a few seconds, no restart.
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SETTINGS_FILE, parseSettings } from './files-settings.mjs'

const arg = (name) => {
  const at = process.argv.indexOf(name)
  return at > 0 ? process.argv[at + 1] : undefined
}
const word = (name) => {
  const value = arg(name)
  if (value === undefined) {
    return undefined
  }
  if (value !== 'on' && value !== 'off') {
    console.error(`${name} must be on or off`)
    process.exit(2)
  }
  return value === 'on'
}
const dir = arg('--dir')
if (!dir) {
  console.error('usage: --dir <profile folder> [--show on|off] [--saving on|off] [--status]')
  process.exit(2)
}
const file = join(dir, SETTINGS_FILE)
let now = { show: false, allowSaving: false }
try {
  const read = parseSettings(readFileSync(file, 'utf8'))
  now = { show: read.show, allowSaving: read.saving }
} catch {
  // No file (or an unusable one): both are off, and a change below writes a good file.
}
const show = word('--show')
const saving = word('--saving')
if (show !== undefined || saving !== undefined) {
  now = { show: show ?? now.show, allowSaving: (show ?? now.show) && (saving ?? now.allowSaving) }
  const temp = `${file}.tmp`
  writeFileSync(temp, `${JSON.stringify(now)}\n`)
  renameSync(temp, file)
}
console.log(
  `Files page: ${now.show ? 'shown' : 'off'}; saving: ${now.allowSaving ? 'allowed' : 'off'}`
)
