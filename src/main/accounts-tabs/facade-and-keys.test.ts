import { describe, expect, it } from 'vitest'
import { parseArray, parseRow } from '../accounts-page/postgres-row-types'
import { decryptPassword, encryptPassword, parseKey } from './crypto-v1'
import { makeKeyBackup, openKeyBackup, passphraseProblem } from './key-backup'
import { toParam } from './sql-facade'

describe('statement parameters', () => {
  it('turns values into text parameters, null staying null', () => {
    expect(toParam(null)).toBeNull()
    expect(toParam(undefined)).toBeNull()
    expect(toParam('a')).toBe('a')
    expect(toParam(7)).toBe('7')
    expect(toParam(true)).toBe('true')
    expect(toParam(new Date('2026-01-02T03:04:05Z'))).toBe('2026-01-02T03:04:05.000Z')
    expect(toParam(['a', 'b"c', 'd\\e'])).toBe('{"a","b\\"c","d\\\\e"}')
    expect(toParam({ a: 1 })).toBe('{"a":1}')
  })
})

describe('rows', () => {
  it('reads text arrays with quotes, escapes and NULL', () => {
    expect(parseArray('{}')).toEqual([])
    expect(parseArray('{a,b}')).toEqual(['a', 'b'])
    expect(parseArray('{"a b","c\\"d",NULL}')).toEqual(['a b', 'c"d', null])
  })

  it('types values by the column type', () => {
    const description = [
      { name: 'b', type: 16 },
      { name: 'n', type: 23 },
      { name: 's', type: 25 },
      { name: 'j', type: 3802 },
      { name: 'd', type: 1184 },
      { name: 'a', type: 1009 }
    ]
    const cells = ['t', '42', 'text', '{"x":1}', '2026-12-29 16:37:46.147077+05:30', '{p,q}']
    const parts: Buffer[] = [Buffer.from([0, 7])]
    for (const cell of [...cells, null]) {
      if (cell === null) {
        const none = Buffer.alloc(4)
        none.writeInt32BE(-1)
        parts.push(none)
      } else {
        const length = Buffer.alloc(4)
        length.writeInt32BE(Buffer.byteLength(cell))
        parts.push(length, Buffer.from(cell))
      }
    }
    parts[0] = Buffer.from([0, 6])
    parts.pop()
    const row = parseRow(description, Buffer.concat(parts))
    expect(row).toMatchObject({ b: true, n: 42, s: 'text', j: { x: 1 }, a: ['p', 'q'] })
    expect(row.d).toBeInstanceOf(Date)
  })
})

describe('the key and its backup', () => {
  it('reads a key file the way the original does, with or without a byte-order mark and a trailing newline', () => {
    const key = Buffer.alloc(32, 9)
    expect(parseKey(`${key.toString('base64')}\n`)?.equals(key)).toBe(true)
    expect(parseKey(`\uFEFF${key.toString('base64')}\r\nignored second line`)?.equals(key)).toBe(
      true
    )
    expect(parseKey('short')).toBeNull()
    expect(parseKey('')).toBeNull()
  })

  it('seals in the original format and refuses a changed or foreign text', () => {
    const key = Buffer.alloc(32, 3)
    const sealed = encryptPassword(key, 'made-up')
    expect(sealed.startsWith('v1:')).toBe(true)
    expect(decryptPassword(key, sealed)).toBe('made-up')
    expect(() => decryptPassword(Buffer.alloc(32, 4), sealed)).toThrow()
    expect(() => decryptPassword(key, 'v2:xxxx')).toThrow()
  })

  it('a backup opens only with its passphrase, and simple passphrases are refused', async () => {
    const key = Buffer.alloc(32, 5)
    const file = await makeKeyBackup(key, 'a made up passphrase 42')
    expect(file).not.toContain(key.toString('base64'))
    expect((await openKeyBackup(file, 'a made up passphrase 42')).equals(key)).toBe(true)
    await expect(openKeyBackup(file, 'another passphrase 4242')).rejects.toThrow()
    await expect(openKeyBackup('{"kind":"x"}', 'a made up passphrase 42')).rejects.toThrow()
    expect(passphraseProblem('aaaaaaaaaaaaaaaa')).not.toBeNull()
    expect(passphraseProblem('abababababababab')).not.toBeNull()
    expect(passphraseProblem('short')).not.toBeNull()
    expect(passphraseProblem('a made up passphrase 42')).toBeNull()
  })
})

describe('the key holder', () => {
  it('is let go when the key cannot be read, and wiped when the last call ends', async () => {
    const { createDbSource } = await import('./db-source')
    const key = Buffer.alloc(32, 7)
    let fail = true
    const files = {
      loadKey: async () => {
        if (fail) {
          throw new Error('unreadable')
        }
        return key
      },
      hasKey: () => true
    }
    const source = createDbSource({ files: files as never })
    await expect(source.refreshKey()).rejects.toThrow()
    expect(source.keyCached()).toEqual({ ok: false, missing: true })
    fail = false
    await source.refreshKey()
    await source.refreshKey()
    expect(source.keyCached().ok).toBe(true)
    source.releaseKey()
    expect(source.keyCached().ok).toBe(true)
    source.releaseKey()
    expect(source.keyCached().ok).toBe(false)
    expect(key.every((byte) => byte === 0)).toBe(true)
  })
})
