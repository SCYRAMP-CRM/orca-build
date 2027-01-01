// The guard is a separate program, so it is compiled here and driven the way the server drives it.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { compileAgentMemoryHelper, windowsCSharpCompiler } from './orcad-agent-memory-helper.mjs'

const root = resolve(import.meta.dirname, '../../../..')
const GIB = 2 ** 30
const available = process.platform === 'win32' && existsSync(windowsCSharpCompiler())
let folder
let helper

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'orca-agent-memory-'))
  helper = join(folder, 'orca-agent-memory.exe')
  if (available) {
    compileAgentMemoryHelper(root, helper)
  }
}, 120_000)
afterAll(() => {
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
})

const process_ = (pid, parent, start, gb, path = 'C:\\tools\\node.exe', command = '') => ({
  pid,
  parent,
  start,
  bytes: Math.round(gb * GIB),
  path,
  command
})
const look = (at, freeGb, processes, extra = {}) => ({
  at,
  committed: (80 - freeGb) * GIB,
  limit: 80 * GIB,
  processes,
  ...extra
})

function replay(frames, args = []) {
  const file = join(folder, 'frames.jsonl')
  writeFileSync(file, frames.map((frame) => JSON.stringify(frame)).join('\n'))
  const run = spawnSync(helper, [...args, '--replay', file], {
    encoding: 'utf8',
    windowsHide: true
  })
  expect(run.stdout).not.toMatch(/^error/m)
  const lines = run.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  return {
    events: lines.slice(0, -1),
    members: lines.at(-1).members.toSorted((a, b) => a.pid - b.pid)
  }
}
const named = (events, name) => events.filter((entry) => entry.event === name)

const claude = 'C:\\bin\\claude.exe'
const codex = 'C:\\bin\\codex.exe'
const shell = 'C:\\Git\\bin\\bash.exe'
const chat = (name, pid, start) => ({ chat: name, pid, start })

describe.runIf(available)('the choice', () => {
  it('names the largest program a chat started, not its larger agent', () => {
    const { events } = replay([
      look(
        20_000,
        5,
        [
          process_(10, 1, 1000, 14, claude),
          process_(11, 10, 2000, 0.1, shell),
          process_(12, 11, 3000, 6),
          process_(20, 1, 1500, 1, claude),
          process_(21, 20, 2500, 9),
          process_(30, 1, 500, 40)
        ],
        { roots: [chat('a', 10, 1000), chat('b', 20, 1500)], orcaPids: [1] }
      )
    ])
    expect(named(events, 'would-end')).toMatchObject([
      { pid: 21, chat: 'b', agentItself: false, bytes: 9 * GIB, freeBytes: 5 * GIB }
    ])
  })

  it('names the agent only when its chat started nothing else', () => {
    const { events } = replay([
      look(20_000, 5, [process_(10, 1, 1000, 14, claude)], { roots: [chat('a', 10, 1000)] })
    ])
    expect(named(events, 'would-end')).toMatchObject([{ pid: 10, agentItself: true }])
  })

  it('counts what a launcher started in its place as the agent', () => {
    const { members, events } = replay([
      look(
        3000,
        5,
        [
          process_(10, 1, 1000, 0.1),
          process_(11, 10, 1200, 8, codex),
          process_(12, 11, 2000, 0.1, shell),
          process_(13, 12, 2100, 3)
        ],
        { roots: [chat('a', 10, 1000)] }
      )
    ])
    expect(members.map((member) => member.agentItself)).toEqual([true, true, false, false])
    expect(named(events, 'would-end')).toMatchObject([{ pid: 13 }])
  })

  it('does nothing while the PC has 10 GB to give, and names one program once', () => {
    const roots = { roots: [chat('a', 10, 1000)] }
    const two = [process_(10, 1, 1000, 1, claude), process_(11, 10, 2000, 3)]
    const three = [...two, process_(12, 10, 5000, 4)]
    const { events } = replay([
      look(2000, 10, two, roots),
      look(4000, 9, two),
      look(6000, 8, two),
      look(8000, 4, three)
    ])
    expect(named(events, 'would-end').map((entry) => [entry.at, entry.pid])).toEqual([
      [4000, 11],
      [8000, 12]
    ])
    expect(named(events, 'low-memory')).toHaveLength(1)
  })

  it('warns once past 12 GB for a chat and 32 GB for all, and again after it has fallen', () => {
    const at = (time, gb) =>
      look(time, 40, [process_(10, 1, 1000, gb, claude), process_(20, 1, 1000, 22, claude)], {
        roots: [chat('a', 10, 1000), chat('b', 20, 1000)]
      })
    const { events } = replay([at(2000, 13), at(4000, 13), at(6000, 2), at(8000, 13)])
    expect(named(events, 'would-warn').map((entry) => [entry.at, entry.chat])).toEqual([
      [2000, 'a'],
      [2000, 'b'],
      [2000, null],
      [8000, 'a'],
      [8000, null]
    ])
    expect(named(events, 'would-end')).toEqual([])
  })
})

describe.runIf(available)('which chat a program is', () => {
  const agent = process_(10, 1, 1000, 1, claude)
  const roots = { roots: [chat('a', 10, 1000)] }

  it('keeps a program with its chat after its parent has ended', () => {
    const { members } = replay([
      look(3000, 40, [agent, process_(11, 10, 2000, 0.1, shell)], roots),
      // The shell has ended; what it started just before is only seen now.
      look(5000, 40, [agent, process_(12, 11, 3500, 1)]),
      look(7000, 40, [agent, process_(12, 11, 3500, 1), process_(13, 12, 6000, 1)])
    ])
    expect(members.map((member) => member.pid)).toEqual([10, 12, 13])
  })

  it('does not tie a later program that got an ended number as its parent', () => {
    const { members } = replay([
      look(3000, 40, [agent, process_(11, 10, 2000, 0.1, shell)], roots),
      look(5000, 40, [agent]),
      look(20_000, 40, [agent, process_(50, 11, 19_000, 5)])
    ])
    expect(members.map((member) => member.pid)).toEqual([10])
  })

  it('leaves the server and the terminal daemon out, with all under them, when a chat started them', () => {
    const { members, events } = replay([
      look(
        3000,
        5,
        [
          agent,
          process_(11, 10, 1100, 2),
          process_(
            20,
            10,
            1200,
            3,
            'C:\\r\\node.exe',
            'node.exe C:\\r\\out\\orcad\\orcad-server.js'
          ),
          process_(21, 20, 1300, 9),
          process_(30, 10, 1400, 3, 'C:\\r\\node.exe', 'node.exe daemon-entry.js --socket x'),
          process_(31, 30, 1500, 20, 'C:\\Windows\\powershell.exe'),
          process_(40, 10, 1600, 30),
          process_(41, 40, 1700, 30)
        ],
        { ...roots, orcaPids: [40] }
      )
    ])
    expect(members.map((member) => member.pid)).toEqual([10, 11])
    expect(named(events, 'would-end')).toMatchObject([{ pid: 11 }])
  })
})

// A stand-in chat: a launcher that starts its "agent" and then a larger program, both outliving it.
const HOLD = (mib) => `const b = Buffer.alloc(${mib} * 1048576, 1); setInterval(() => b[0], 1000)`
const STANDIN = `
const { spawn } = require('node:child_process')
const hold = (code) => spawn(process.execPath, ['-e', code], { detached: true, stdio: 'ignore', windowsHide: true })
const agent = hold(${JSON.stringify(HOLD(20))})
setTimeout(() => {
  const tool = hold(${JSON.stringify(HOLD(150))})
  process.stdout.write(JSON.stringify([agent.pid, tool.pid]) + '\\n')
}, 100)
setInterval(() => {}, 1000)
`

async function until(read, timeoutMs = 20_000) {
  const end = Date.now() + timeoutMs
  for (;;) {
    let value
    try {
      value = read()
    } catch {
      value = undefined
    }
    if (value || Date.now() > end) {
      return value
    }
    await new Promise((done) => setTimeout(done, 100))
  }
}

const isRunning = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

describe.runIf(available)('the running helper', () => {
  const started = []
  afterEach(() => {
    for (const pid of started.splice(0)) {
      if (isRunning(pid)) {
        process.kill(pid)
      }
    }
  })

  function startHelper(data) {
    const child = spawn(
      helper,
      [
        '--server',
        String(process.pid),
        '--data',
        data,
        '--every-ms',
        '200',
        '--per-chat-gb',
        '0.1',
        '--all-gb',
        '32',
        '--pretend-pc',
        join(data, 'pc.txt')
      ],
      { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }
    )
    started.push(child.pid)
    return child
  }

  it('ends when its server does, though its input is still open', async () => {
    const data = mkdtempSync(join(folder, 'data-'))
    const server = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      stdio: 'ignore'
    })
    started.push(server.pid)
    const running = spawn(helper, ['--server', String(server.pid), '--data', data], {
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true
    })
    started.push(running.pid)
    await new Promise((done) => running.stdout.once('data', done))
    server.kill()
    expect(await until(() => running.exitCode !== null)).toBe(true)
  }, 60_000)

  it('records without touching anything, and a new one takes the programs over', async () => {
    const data = mkdtempSync(join(folder, 'data-'))
    mkdirSync(join(data, 'agent-jobs'))
    writeFileSync(join(data, 'pc.txt'), `${75 * GIB} ${80 * GIB}`)
    const history = () =>
      readFileSync(join(data, 'agent-jobs', 'memory.jsonl'), 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
    const list = () =>
      JSON.parse(readFileSync(join(data, 'watchdog', 'job-processes.json'), 'utf8')).processes

    const first = startHelper(data)
    const standin = spawn(process.execPath, ['-e', STANDIN], {
      stdio: ['ignore', 'pipe', 'ignore']
    })
    started.push(standin.pid)
    first.stdin.write(`chat\tstand-in\t${standin.pid}\t${Date.now()}\n`)
    const [agent, tool] = JSON.parse(
      await new Promise((done) => standin.stdout.once('data', (text) => done(String(text))))
    )
    started.push(agent, tool)

    // The tool needs a moment to fill its memory before it is the largest.
    const chosen = await until(() =>
      history().find((entry) => entry.event === 'would-end' && entry.pid === tool)
    )
    expect(chosen).toMatchObject({ chat: 'stand-in', agentItself: false })
    expect(await until(() => history().find((entry) => entry.event === 'would-warn'))).toBeTruthy()
    expect(
      list()
        .map((entry) => entry.pid)
        .toSorted()
    ).toEqual([standin.pid, agent, tool].toSorted())
    expect([standin.pid, agent, tool].every(isRunning)).toBe(true)

    first.kill()
    standin.kill()
    await until(() => !isRunning(first.pid) && !isRunning(standin.pid))
    expect([agent, tool].every(isRunning)).toBe(true)

    const second = startHelper(data)
    const kept = await until(() => {
      const pids = list().map((entry) => entry.pid)
      return pids.length === 2 ? list() : null
    })
    expect(kept.map((entry) => [entry.pid, entry.job]).toSorted()).toEqual(
      [
        [agent, 'stand-in'],
        [tool, 'stand-in']
      ].toSorted()
    )

    second.stdin.end()
    expect(await until(() => second.exitCode !== null)).toBe(true)
    expect([agent, tool].every(isRunning)).toBe(true)
  }, 90_000)
})
