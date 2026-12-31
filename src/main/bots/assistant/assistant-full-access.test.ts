import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { assistantFixture } from '../../../shared/bots/assistant-test-fixture'

const userData = mkdtempSync(join(tmpdir(), 'assistant-full-access-'))
vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => userData })
}))
const saved: { mode: string } = { mode: 'full-access' }
vi.mock('../../native-chat/agent-session-wire/host/structured-agent-session-registry', () => ({
  getStructuredAgentSessionHost: () => ({
    deps: { store: { getRecord: () => ({ permissionMode: saved.mode }) } }
  })
}))

import {
  addJobFolders,
  assistantFullAccess,
  forgetAssistantFullAccess,
  loadAssistantFullAccess,
  noteAssistantPermissionPick,
  readJobFolders
} from './assistant-full-access'

const runtime = assistantFixture<Parameters<typeof assistantFullAccess>[0]>({
  bots: { list: () => [{ assistantChat: { sessionId: 'a1', folderWorkspaceId: 'f' } }] }
})

afterAll(() => rmSync(userData, { recursive: true, force: true }))
beforeEach(async () => {
  saved.mode = 'full-access'
  await noteAssistantPermissionPick(runtime, 'a1', 'ask')
})

describe('the Assistant’s Full access', () => {
  it('a chat that only started in Full access gives its jobs nothing', () => {
    expect(assistantFullAccess(runtime)).toBe(false)
  })
  it('counts once picked, stops at once when the chat asks again, and survives a restart', async () => {
    await noteAssistantPermissionPick(runtime, 'a1', 'full-access')
    expect(assistantFullAccess(runtime)).toBe(true)
    forgetAssistantFullAccess()
    // Not read yet: asks.
    expect(assistantFullAccess(runtime)).toBe(false)
    await loadAssistantFullAccess()
    expect(assistantFullAccess(runtime)).toBe(true)
    saved.mode = 'ask'
    expect(assistantFullAccess(runtime)).toBe(false)
  })
  it('a pick in another chat changes nothing', async () => {
    await noteAssistantPermissionPick(runtime, 'other', 'full-access')
    expect(assistantFullAccess(runtime)).toBe(false)
  })
  it('remembers the folders each job made, also after a restart', async () => {
    await addJobFolders('d1', ['c:/cache/job'])
    await addJobFolders('d1', ['c:/cache/job', 'c:/cache/other'])
    forgetAssistantFullAccess()
    await loadAssistantFullAccess()
    expect(readJobFolders('d1')).toEqual(['c:/cache/job', 'c:/cache/other'])
    expect(readJobFolders('d2')).toEqual([])
  })
})
