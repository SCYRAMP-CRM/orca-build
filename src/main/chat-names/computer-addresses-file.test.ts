import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readComputerAddresses, writeComputerAddress } from './computer-addresses-file'

let dir = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'orca-addresses-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('computer addresses', () => {
  it('saves, changes and forgets one computer without touching the others', () => {
    expect(readComputerAddresses(dir)).toEqual({})
    expect(writeComputerAddress(dir, 'lap', 'lap.ts.net:16788/orca')).toBe(true)
    expect(writeComputerAddress(dir, 'pc', 'https://pc.ts.net:16787')).toBe(true)
    expect(readComputerAddresses(dir)).toEqual({
      lap: 'https://lap.ts.net:16788',
      pc: 'https://pc.ts.net:16787'
    })
    expect(writeComputerAddress(dir, 'lap', null)).toBe(true)
    expect(readComputerAddresses(dir)).toEqual({ pc: 'https://pc.ts.net:16787' })
  })
  it('refuses a bad address and keeps what was saved', () => {
    writeComputerAddress(dir, 'lap', 'https://lap.ts.net:16788')
    expect(writeComputerAddress(dir, 'lap', 'javascript:alert(1)')).toBe(false)
    expect(readComputerAddresses(dir)).toEqual({ lap: 'https://lap.ts.net:16788' })
  })
  it('ignores a damaged or edited file', () => {
    writeFileSync(join(dir, 'orca-chat-names-addresses.json'), '{"lap":"ftp://x","pc":5}')
    expect(readComputerAddresses(dir)).toEqual({})
    writeFileSync(join(dir, 'orca-chat-names-addresses.json'), 'not json')
    expect(readComputerAddresses(dir)).toEqual({})
  })
  it('holds addresses only: no names, no code', () => {
    writeComputerAddress(dir, 'lap', 'https://lap.ts.net:16788')
    expect(readFileSync(join(dir, 'orca-chat-names-addresses.json'), 'utf8')).not.toMatch(/code/i)
  })
})
