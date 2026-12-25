import { writeFixture } from './chat-names-write.test-fixture'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  readChatNamesState,
  removeChatNamesState,
  writeChatNamesState,
  type ChatNamesState
} from './chat-names-state-file'

const connected: ChatNamesState = {
  code: 'made-up-key.made-up-secret',
  lastSentAt: '2026-12-25T10:00:00.000Z',
  problem: null,
  computers: [],
  chats: []
}
const later: ChatNamesState = { ...connected, lastSentAt: '2026-12-25T10:01:00.000Z' }

let dir = ''
const file = (): string => join(dir, 'orca-chat-names.json')
const write = (state: ChatNamesState): Promise<void> =>
  writeChatNamesState(writeFixture, dir, state)
/** What the sudden shutdown left: the file at its full length, every byte zero. */
const zero = (): void => writeFileSync(file(), Buffer.alloc(23_740))

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'chat-names-state-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('the saved connection', () => {
  it('survives its file being left as zero bytes', async () => {
    await write(connected)
    await write(later)
    zero()
    expect(await readChatNamesState(dir)).toEqual(later)
    await write(later)
    expect(JSON.parse(readFileSync(file(), 'utf8'))).toEqual(later)
  })

  it('is not connected when there is nothing to fall back to', async () => {
    zero()
    expect(await readChatNamesState(dir)).toBeNull()
  })

  it('is not brought back once removed', async () => {
    await write(connected)
    rmSync(file())
    expect(await readChatNamesState(dir)).toBeNull()
    await write(connected)
    await removeChatNamesState(dir)
    expect(readdirSync(dir).filter((name) => name.startsWith('orca-chat-names'))).toEqual([])
  })
})
