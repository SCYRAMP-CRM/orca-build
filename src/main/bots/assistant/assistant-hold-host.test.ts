import { assistantFixture } from '../../../shared/bots/assistant-test-fixture'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const settings: {
  enabled: boolean
  maxWorkers: number
  livePlaces: string[]
  holdTestFolders: string[]
  holdJobs: boolean
} = {
  enabled: true,
  maxWorkers: 10,
  livePlaces: ['C:\\live\\one'],
  holdTestFolders: [],
  holdJobs: true
}
vi.mock('../bot-assistant-settings', () => ({
  readAssistantSettings: () => settings,
  assistantJobsHeld: () => settings.holdJobs
}))
const tree: { role: string | null } = {
  role: null
}
vi.mock('./assistant-context', () => ({
  assistantInUse: () => true,
  assistantTreeContext: () => ({
    reader: {
      dispatchOfSession: () => ({
        id: 'd9',
        creator_dispatch_id: null,
        creator_orca_session_id: null
      })
    }
  })
}))
vi.mock('./assistant-tree', () => ({
  assistantRole: () => tree.role,
  isAssistantSpawned: () => tree.role === 'worker'
}))

import {
  assistantSessionHold,
  builtInLivePlaces,
  holdRestartWanted,
  launchedWithAssistantHold,
  requireHoldBeforeJob
} from './assistant-hold-host'
import { readTextForHold } from '../../claude/claude-assistant-hold-files'

const lead = { id: 'b1', name: 'Lead Bot', chatSessionId: 'home-1', homes: [] }
const runtime = (bots: unknown[]) =>
  assistantFixture<Parameters<typeof assistantSessionHold>[0]>({
    bots: { list: () => bots },
    getOrchestrationDb: () => ({})
  })

beforeEach(() => {
  tree.role = null
  settings.enabled = true
})

describe('which chats get the hold while the extra check is on', () => {
  it('an ordinary chat gets none', async () => {
    expect(await assistantSessionHold(runtime([lead]), 'some-other-chat')).toBeNull()
  })
  it('a tree worker gets one whose hook must not fail open, even with the switch off', async () => {
    tree.role = 'worker'
    settings.enabled = false
    const hold = await assistantSessionHold(runtime([lead]), 'w1')
    expect(hold?.atLaunchWorker).toBe(true)
    expect(launchedWithAssistantHold('w1')).toBe(true)
  })
  it('a Lead Bot Home chat gets one while the Assistant is on, and not when it is off', async () => {
    expect((await assistantSessionHold(runtime([lead]), 'home-1'))?.atLaunchWorker).toBe(false)
    settings.enabled = false
    expect(await assistantSessionHold(runtime([lead]), 'home-1')).toBeNull()
  })
  it('the Assistant itself gets none from here', async () => {
    tree.role = 'assistant'
    expect(await assistantSessionHold(runtime([lead]), 'a1')).toBeNull()
  })
  it('a Home chat of another bot gets none', async () => {
    expect(
      await assistantSessionHold(runtime([{ ...lead, name: 'Sales Bot' }]), 'home-1')
    ).toBeNull()
  })
})

describe('with the extra check off', () => {
  it('a job gets no hold, so it runs like any chat of its access mode', async () => {
    tree.role = 'worker'
    settings.holdJobs = false
    expect(await assistantSessionHold(runtime([lead]), 'w9')).toBeNull()
    settings.holdJobs = true
  })
})

describe('the real test: a folder named in the settings', () => {
  const inside = async () => 'C:\\tests\\realtest\\work'
  it('a chat started inside a listed folder is held like a tree worker, with nothing else on', async () => {
    settings.holdTestFolders = ['c:/Tests/RealTest']
    const hold = await assistantSessionHold(runtime([]), 'real-1', inside)
    expect(hold?.atLaunchWorker).toBe(true)
    expect(hold?.isTreeWorker()).toBe(true)
    expect(launchedWithAssistantHold('real-1')).toBe(true)
    settings.holdTestFolders = []
  })
  it('a chat started outside it gets nothing', async () => {
    settings.holdTestFolders = ['c:/Tests/RealTest']
    expect(
      await assistantSessionHold(runtime([]), 'real-2', async () => 'C:\\other\\folder')
    ).toBeNull()
    expect(
      await assistantSessionHold(runtime([]), 'real-3', async () => 'C:\\tests\\realtest-more')
    ).toBeNull()
    settings.holdTestFolders = []
  })
  it('unused when the list is empty: the launch folder is not even asked', async () => {
    const asked = vi.fn(async () => 'C:\\tests\\realtest')
    expect(await assistantSessionHold(runtime([]), 'real-4', asked)).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })
  it('a folder that cannot be read gives no hold, and the asking hook still denies a push and a delete there', async () => {
    settings.holdTestFolders = ['c:/Tests/RealTest']
    expect(
      await assistantSessionHold(runtime([]), 'real-5', async () => {
        throw new Error('gone')
      })
    ).toBeNull()
    const hold = await assistantSessionHold(runtime([]), 'real-6', inside)
    const call = (command: string) =>
      hold?.hook(
        assistantFixture({
          hook_event_name: 'PreToolUse',
          tool_name: 'Bash',
          tool_input: { command },
          cwd: 'C:\\tests\\realtest\\work'
        }),
        'id',
        { signal: new AbortController().signal }
      )
    const decision = (out: unknown) =>
      assistantFixture<{ hookSpecificOutput?: { permissionDecision?: string } }>(out)
        .hookSpecificOutput?.permissionDecision
    expect(decision(await call('git push origin main'))).toBe('ask')
    expect(decision(await call('rm old.txt'))).toBe('ask')
    expect(decision(await call('ls'))).toBe('allow')
    settings.holdTestFolders = []
  })
})

describe('a chat running without the hold', () => {
  it('is asked to restart before its first job, and the restart clears the ask', async () => {
    expect(requireHoldBeforeJob('home-7')).toBe(false)
    expect(holdRestartWanted('home-7')).toBe(true)
    tree.role = 'instance'
    await assistantSessionHold(runtime([lead]), 'home-7')
    expect(holdRestartWanted('home-7')).toBe(false)
    expect(requireHoldBeforeJob('home-7')).toBe(true)
  })
})

describe('what the hold reads from this computer', () => {
  it('lists the fixed live places', async () => {
    const places = builtInLivePlaces().join('|').toLowerCase()
    expect(places).toContain('.ssh')
    expect(places).toContain('.claude')
    expect(places).toContain('.codex')
  })
  it('a missing file reads as null', async () => {
    expect(await readTextForHold('C:\\no\\such\\file.sh')).toBeNull()
  })
})
