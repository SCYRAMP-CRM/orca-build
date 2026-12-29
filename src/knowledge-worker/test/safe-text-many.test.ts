import assert from 'node:assert/strict'
import { test } from 'vitest'
import { safeText } from '../safe-text.ts'

// Made-up secrets by the thousand: every way of writing one, with every kind of value. The rules were not written against these.
let seed = 7
const next = (n: number): number => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff
  return seed % n
}
const pick = (from: string, n: number): string =>
  Array.from({ length: n }, () => from[next(from.length)]).join('')
const LOW = 'abcdefghjkmnpqrstuvwxyz'
const UP = LOW.toUpperCase()
const values: Record<string, () => string> = {
  word: () => pick(LOW, 7 + next(4)),
  wordNumber: () => `${pick(UP, 1)}${pick(LOW, 5)}${pick('23456789', 3)}`,
  mixed: () => `${pick(UP, 2)}${pick(LOW, 4)}@${pick('23456789', 4)}`,
  key: () => pick(`${LOW}${UP}23456789`, 32),
  hex: () => pick('abcdef0123456789', 40),
  code: () => pick('123456789', 6)
}
const named: string[] = [
  'the password: $',
  'Password=$',
  'pwd is $',
  'here is the api key: $ thanks',
  'token = "$"',
  '{"password":"$"}',
  '{"smtp":{"smtpPass":"$","port":587}}',
  '{\\"client_secret\\":\\"$\\"}',
  'DB_PASS=$ npm start',
  'export GITHUB_TOKEN=$',
  'tool --token $ --verbose',
  'https://u:$@host.example/path',
  'https://host.example/cb?token=$&x=1',
  'wifi password hai $',
  'secret => $',
  'login: arun password: $',
  'use pin $ to open',
  'My password for the bank site is $',
  '- **Password:** `$`',
  '| password | $ |',
  'password\t$',
  'passwords: $'
]
const bareForms: string[] = ['use $ to get in', 'here you go $', 'it is `$`', 'user arun, $']

function leaks(templates: string[], kinds: string[]): { tried: number; kept: string[] } {
  const kept: string[] = []
  let tried = 0
  for (const template of templates) {
    for (const kind of kinds) {
      for (let i = 0; i < 40; i += 1) {
        const value = values[kind]!()
        const text = template.replace('$', () => value)
        tried += 1
        if (safeText(text).includes(value)) {
          kept.push(`${kind}: ${template}`)
          break
        }
      }
    }
  }
  return { tried, kept }
}

test('a secret with its name beside it never stays, whatever it looks like', () => {
  const { tried, kept } = leaks(named, Object.keys(values))
  assert.ok(tried > 4000)
  assert.deepEqual(kept, [])
})

test('a key or a mixed password with no name beside it does not stay either', () => {
  assert.deepEqual(leaks(bareForms, ['mixed', 'key', 'hex']).kept, [])
})

test('card numbers of every spacing', () => {
  const kept: string[] = []
  for (let i = 0; i < 500; i += 1) {
    const body = `4${pick('0123456789', 14)}`
    let sum = 0
    for (let k = 0; k < 15; k += 1) {
      const n = Number(body[14 - k]) * (k % 2 === 0 ? 2 : 1)
      sum += n > 9 ? n - 9 : n
    }
    const card = body + String((10 - (sum % 10)) % 10)
    const shown = [card, card.replace(/(.{4})(?=.)/g, '$1 '), card.replace(/(.{4})(?=.)/g, '$1-')][
      i % 3
    ]!
    if (safeText(`paid with ${shown} today`).includes(shown.slice(0, 9))) {
      kept.push(shown)
    }
  }
  assert.deepEqual(kept, [])
})
