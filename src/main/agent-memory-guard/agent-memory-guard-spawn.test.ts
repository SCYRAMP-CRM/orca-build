import type { ProcessSpec } from '@orca/process-host/process-spec'
import type { ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAppEnvironment, type AppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { spawnProviderProcess } from '../provider-process/provider-process-spawn'
import { watchChatProgram } from './agent-memory-guard-spawn'
import { agentMemorySettingsPath, readAgentMemorySettings } from './agent-memory-settings'

const helper = vi.hoisted(() => ({ track: vi.fn(), setSizes: vi.fn(), stop: vi.fn() }))
vi.mock('./agent-memory-helper', () => ({ createAgentMemoryHelper: () => helper }))

let dataDir: string

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'orca-memory-guard-'))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double; only the members given here are used.
  setAppEnvironment({
    getPath: () => dataDir,
    getAppPath: () => dataDir
  } as unknown as AppEnvironment)
  helper.track.mockClear()
})
afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true })
})

function writeSettings(text: string): void {
  mkdirSync(dirname(agentMemorySettingsPath(dataDir)), { recursive: true })
  writeFileSync(agentMemorySettingsPath(dataDir), text)
}

/** Launches the way a Windows chat does and returns what reached the operating system. */
function launch(env: Record<string, string>): ProcessSpec {
  let started!: ProcessSpec
  spawnProviderProcess(
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double; only the members given here are used.
    {
      program: 'agent.exe',
      args: [],
      command: 'agent.exe',
      env,
      cwd: dataDir,
      detached: false,
      supervised: false
    } as unknown as Parameters<typeof spawnProviderProcess>[0],
    (spec) => {
      started = spec
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double; only the members given here are used.
      return { pid: 42, stdin: {}, stdout: {}, stderr: {} } as unknown as ChildProcess
    }
  )
  return started
}

const chat = { ORCA_AGENT_SESSION_ID: 'chat-a' }

describe('limits.json', () => {
  it('is off without a file, and says nothing', async () => {
    const log = vi.fn()
    expect((await readAgentMemorySettings(dataDir, log)).enabled).toBe(false)
    expect(log).not.toHaveBeenCalled()
  })

  it.each(['{', '[]', '{}', '{"enabled":"yes"}', '{"enabled":true,"perJobGb":-1}'])(
    'is off when the file is damaged (%s), with one line in the log',
    async (text) => {
      writeSettings(text)
      const log = vi.fn()
      expect((await readAgentMemorySettings(dataDir, log)).enabled).toBe(false)
      expect(log).toHaveBeenCalledTimes(1)
    }
  )

  it('reads a file Windows PowerShell wrote', async () => {
    writeSettings('\uFEFF{"enabled": true}')
    expect(await readAgentMemorySettings(dataDir, vi.fn())).toEqual({
      enabled: true,
      enforce: false,
      perJobGb: 12,
      totalGb: 32
    })
  })
})

describe.runIf(process.platform === 'win32')('a chat launch', () => {
  it('starts the same program with the same environment, with or without the guard', async () => {
    const off = launch(chat)
    writeSettings('{"enabled": true}')
    const on = launch(chat)
    expect(on).toEqual(off)
    expect(on.env).toBe(chat)
    // Naming it runs on after the start: let it finish inside this test.
    await vi.waitFor(() => expect(helper.track).toHaveBeenCalled())
  })

  it('is named to the guard only while the file turns it on', async () => {
    const name = () => watchChatProgram(chat, 42, 'win32')
    await name()
    writeSettings('{"enabled": false}')
    await name()
    expect(helper.track).not.toHaveBeenCalled()
    writeSettings('{"enabled": true}')
    await name()
    expect(helper.track).toHaveBeenCalledExactlyOnceWith('chat-a', 42)
    writeSettings('{"enabled": false}')
    await name()
    expect(helper.stop).toHaveBeenCalled()
    expect(helper.track).toHaveBeenCalledTimes(1)
  })

  it('that belongs to no chat is not named', async () => {
    writeSettings('{"enabled": true}')
    await watchChatProgram({ PATH: 'x' }, 42, 'win32')
    expect(helper.track).not.toHaveBeenCalled()
  })

  it('names the program the launch started', async () => {
    writeSettings('{"enabled": true}')
    launch(chat)
    await vi.waitFor(() => expect(helper.track).toHaveBeenCalledExactlyOnceWith('chat-a', 42))
  })
})
