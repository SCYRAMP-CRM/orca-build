import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { writeUpdateFailure } from '../../../shared/orca-watchdog/watchdog-state-files'
import { readUpdateFailure } from '../../../shared/orca-watchdog/watchdog-state-reads'
import { writeStructuredAgentSessionOrcaNote } from '../../native-chat/agent-session-wire/structured-agent-session-orca-note'
import { tellUpdateFailure, UPDATE_FAILED_TEXT } from './update-failure-note'

vi.mock('../../native-chat/agent-session-wire/structured-agent-session-orca-note', () => ({
  writeStructuredAgentSessionOrcaNote: vi.fn(async () => {})
}))

const note = vi.mocked(writeStructuredAgentSessionOrcaNote)
let dataDir: string

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'orca-update-note-'))
  note.mockClear()
})

afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true })
})

const hostWith = (...chats: string[]) =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double; only the members given here are used.
  ({
    deps: { store: { getRecord: (id: string) => (chats.includes(id) ? {} : null) } }
  }) as unknown as Parameters<typeof tellUpdateFailure>[1]

describe('a failed update a chat asked for', () => {
  it('is said once in that chat', async () => {
    writeUpdateFailure(dataDir, { session: 'a', action: 'publish', at: 5 })
    await tellUpdateFailure(dataDir, hostWith('a'))
    await tellUpdateFailure(dataDir, hostWith('a'))
    expect(note).toHaveBeenCalledTimes(1)
    expect(note.mock.calls[0]?.slice(1, 4)).toMatchObject([
      'a',
      'update-failed:5',
      { text: UPDATE_FAILED_TEXT.publish }
    ])
  })

  it('waits for a server that cannot say it yet', async () => {
    writeUpdateFailure(dataDir, { session: 'a', action: 'rollback', at: 5 })
    await tellUpdateFailure(dataDir, null)
    expect(await readUpdateFailure(dataDir)).not.toBeNull()
    note.mockRejectedValueOnce(new Error('not yet'))
    await expect(tellUpdateFailure(dataDir, hostWith('a'))).rejects.toThrow('not yet')
    expect(await readUpdateFailure(dataDir)).not.toBeNull()
  })

  it('is dropped for a chat that is gone', async () => {
    writeUpdateFailure(dataDir, { session: 'gone', action: 'publish', at: 5 })
    await tellUpdateFailure(dataDir, hostWith())
    expect(note).not.toHaveBeenCalled()
    expect(await readUpdateFailure(dataDir)).toBeNull()
  })
})
