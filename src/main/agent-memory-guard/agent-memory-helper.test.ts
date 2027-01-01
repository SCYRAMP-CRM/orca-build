import type { PipedProcessSpec } from '@orca/process-host/process-spec'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAgentMemoryHelper } from './agent-memory-helper'

let folder: string
let helperPath: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'orca-memory-helper-'))
  helperPath = join(folder, 'orca-agent-memory.exe')
  writeFileSync(helperPath, 'program')
  writeFileSync(`${helperPath}.sha256`, `${createHash('sha256').update('program').digest('hex')}\n`)
  vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'Date'] })
  vi.setSystemTime(1_000)
})
afterEach(() => {
  vi.useRealTimers()
  rmSync(folder, { recursive: true, force: true })
})

function fakeHelpers() {
  const children: { sent: () => string; process: ChildProcessWithoutNullStreams }[] = []
  const specs: PipedProcessSpec[] = []
  const spawn = vi.fn((spec: PipedProcessSpec) => {
    let sent = ''
    const stdin = new PassThrough()
    stdin.on('data', (text) => (sent += text))
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the stand-in helper made above; only these members are used.
    const child = Object.assign(new EventEmitter(), {
      stdin,
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      unref: () => {},
      kill: vi.fn(() => child.emit('exit', null))
    }) as unknown as ChildProcessWithoutNullStreams
    specs.push(spec)
    children.push({ sent: () => sent, process: child })
    return child
  })
  return { spawn, children, specs }
}

function start(path = helperPath) {
  const fake = fakeHelpers()
  const log = vi.fn()
  const helper = createAgentMemoryHelper({
    helperPath: path,
    dataDir: folder,
    serverPid: 7,
    sizes: { perChatGb: 12, totalGb: 32 },
    log,
    spawn: fake.spawn
  })
  return { ...fake, log, helper }
}

/** Real file reads finish outside the fake clock. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn++) {
    await new Promise((done) => setImmediate(done))
  }
}

describe('the memory guard helper', () => {
  it('is started by the first chat, without making that chat wait, and is told each chat', async () => {
    const { helper, spawn, specs, children } = start()
    helper.track('chat-a', 11)
    expect(spawn).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1))
    vi.setSystemTime(2_000)
    helper.track('chat-b', 12)
    helper.setSizes({ perChatGb: 10, totalGb: 32 })
    await settle()
    expect(specs[0]!.args).toEqual([
      '--server',
      '7',
      '--data',
      folder,
      '--per-chat-gb',
      '12',
      '--all-gb',
      '32'
    ])
    expect(children[0]!.sent()).toBe(
      'chat\tchat-a\t11\t1000\nchat\tchat-b\t12\t2000\nsizes\t10\t32\n'
    )
    helper.stop()
  })

  it.each([
    ['is missing', () => join(folder, 'absent.exe')],
    ['does not match its hash', () => (writeFileSync(helperPath, 'changed'), helperPath)]
  ])('is not started when the file %s, with one line in the log', async (_, path) => {
    const { helper, spawn, log } = start(path())
    helper.track('chat-a', 11)
    await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(1))
    helper.track('chat-b', 12)
    await settle()
    expect(spawn).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledTimes(1)
    helper.stop()
  })

  it('that dies is replaced and told the chats that still run, with one line in the log', async () => {
    const { helper, spawn, children, log } = start()
    helper.track('chat-a', 11)
    helper.track('chat-b', 12)
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1))
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the stand-in helper made above; only these members are used.
    ;(children[0]!.process.stdout as PassThrough).write('gone\t11\nalive\n')
    await settle()
    children[0]!.process.emit('exit', 1)
    await vi.advanceTimersByTimeAsync(5_000)
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(2))
    await settle()
    expect(children[1]!.sent()).toBe('chat\tchat-b\t12\t1000\n')
    expect(log).toHaveBeenCalledTimes(1)
    helper.stop()
  })

  it('that stops answering is ended', async () => {
    const { helper, spawn, children } = start()
    helper.track('chat-a', 11)
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1))
    await vi.advanceTimersByTimeAsync(40_000)
    expect(children[0]!.process.kill).toHaveBeenCalled()
    helper.stop()
  })

  it('is not ended for silence while the server itself was stalled', async () => {
    const { helper, spawn, children } = start()
    helper.track('chat-a', 11)
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1))
    vi.setSystemTime(Date.now() + 120_000)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(children[0]!.process.kill).not.toHaveBeenCalled()
    helper.stop()
  })
})
