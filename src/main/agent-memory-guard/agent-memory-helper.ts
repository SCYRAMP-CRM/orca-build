// Runs the guard program beside this server. Nothing here is ever waited for: a helper that is missing,
// damaged, dead or hung costs the record, one line in the log, and nothing of any chat.
import { spawnProcess } from '@orca/process-host'
import type { PipedProcessSpawner } from '@orca/process-host/process-spec'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { dirname } from 'node:path'

/** The helper says it is alive at every look, so this long without a word means it hangs. */
const HANGING_AFTER_MS = 30_000
const RESTART_AFTER_MS = 5_000
const MAX_STARTS = 5

export type AgentMemorySizes = { perChatGb: number; totalGb: number }

export type AgentMemoryHelper = {
  /** A program the server just started for a chat. */
  track: (chatId: string, pid: number) => void
  setSizes: (sizes: AgentMemorySizes) => void
  /** Ends the helper; no other program is touched. */
  stop: () => void
}

export function createAgentMemoryHelper(options: {
  helperPath: string
  dataDir: string
  serverPid: number
  sizes: AgentMemorySizes
  log: (message: string) => void
  spawn?: PipedProcessSpawner
}): AgentMemoryHelper {
  const { helperPath, dataDir, serverPid, log, spawn = spawnProcess } = options
  let sizes = options.sizes
  /** Chat programs by process number, told again to a helper that replaces one that ended. */
  const chats = new Map<number, { chatId: string; at: number }>()
  let child: ReturnType<PipedProcessSpawner> | null = null
  let starting = false
  let starts = 0
  let stopped = false
  let reported = false
  let silence: ReturnType<typeof setTimeout> | null = null

  const report = (message: string): void => {
    if (!reported) {
      reported = true
      log(`${message}; chats are not affected`)
    }
  }
  const send = (line: string): void => {
    child?.stdin.write(`${line}\n`)
  }
  const sendChat = (pid: number, chat: { chatId: string; at: number }): void =>
    send(`chat\t${chat.chatId}\t${pid}\t${chat.at}`)

  const unwatch = (): void => {
    if (silence) {
      clearTimeout(silence)
      silence = null
    }
  }
  /** Armed again by every word from the helper. */
  const watch = (helper: ReturnType<PipedProcessSpawner>): void => {
    unwatch()
    const armedAt = Date.now()
    silence = setTimeout(() => {
      // A server that was itself stalled has not read what the helper said meanwhile.
      if (Date.now() - armedAt > HANGING_AFTER_MS * 1.5) {
        watch(helper)
        return
      }
      report('the memory guard helper stopped answering and is ended')
      helper.kill()
    }, HANGING_AFTER_MS)
    silence.unref()
  }

  async function launch(): Promise<void> {
    const [program, expected] = await Promise.all([
      readFile(helperPath),
      readFile(`${helperPath}.sha256`, 'utf8')
    ])
    if (createHash('sha256').update(program).digest('hex') !== expected.trim()) {
      throw new Error(`${helperPath} does not match its hash`)
    }
    if (stopped) {
      return
    }
    const next = spawn({
      program: helperPath,
      args: [
        '--server',
        String(serverPid),
        '--data',
        dataDir,
        '--per-chat-gb',
        String(sizes.perChatGb),
        '--all-gb',
        String(sizes.totalGb)
      ],
      cwd: dirname(helperPath),
      stdio: 'pipe'
    })
    const ended = (why: string): void => {
      if (child !== next) {
        return
      }
      child = null
      unwatch()
      if (stopped) {
        return
      }
      report(`the memory guard helper ended (${why})`)
      setTimeout(start, RESTART_AFTER_MS).unref()
    }
    next.on('error', (error) => ended(String(error)))
    next.on('exit', (code) => ended(`code ${code}`))
    next.stdin.on('error', () => {})
    next.stderr.resume()
    createInterface({ input: next.stdout }).on('line', (line) => {
      if (child === next) {
        watch(next)
      }
      const [word, value = ''] = line.split('\t')
      if (word === 'gone') {
        chats.delete(Number(value))
      } else if (word === 'error') {
        report(`the memory guard could not look: ${value}`)
      }
    })
    // The server's own end closes the helper's input; it must not be kept waiting for the helper.
    next.unref()
    for (const stream of [next.stdin, next.stdout, next.stderr]) {
      if ('unref' in stream && typeof stream.unref === 'function') {
        stream.unref()
      }
    }
    child = next
    watch(next)
    for (const [pid, chat] of chats) {
      sendChat(pid, chat)
    }
  }

  function start(): void {
    if (stopped || starting || child || starts >= MAX_STARTS) {
      return
    }
    starting = true
    starts += 1
    launch()
      .catch((error) => {
        report(`the memory guard helper could not start: ${String(error)}`)
        starts = MAX_STARTS
      })
      .finally(() => {
        starting = false
      })
  }

  return {
    track: (chatId, pid) => {
      const chat = { chatId, at: Date.now() }
      chats.set(pid, chat)
      if (child) {
        sendChat(pid, chat)
      } else {
        start()
      }
    },
    setSizes: (next) => {
      if (next.perChatGb !== sizes.perChatGb || next.totalGb !== sizes.totalGb) {
        sizes = next
        send(`sizes\t${next.perChatGb}\t${next.totalGb}`)
      }
    },
    stop: () => {
      stopped = true
      unwatch()
      child?.stdin.end()
      child = null
    }
  }
}
