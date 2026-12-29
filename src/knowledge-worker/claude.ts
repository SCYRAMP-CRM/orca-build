import { readFileSync } from 'node:fs'
import { createConnection } from 'node:net'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { WorkerState } from './state.ts'
import { type Claude, type ClaudeAnswer, type Engine, type Loose, StopForNow } from './types.ts'

// Claude for the worker, lent by the Orca server on this computer (knowledgeClaude.*). Orca starts the Claude process with the lent
// subscription; what comes back here is words and counts. No token, no login and no Claude process on this side.

/** What Orca hands the worker it started, on its input: the right to ask, and which models to ask for (chosen in Orca's own file). */
export type Lent = { ticket: string; models: { small: string; large: string } }
const REPLY_LIMIT = 8 * 1024 * 1024

export type OrcaCall = (method: string, params: Record<string, unknown>) => Promise<Loose>

/** One call to the Orca server over its own socket, as the orca command line makes it. */
export function orcaCaller(userData: string, timeoutMs = 40_000): OrcaCall {
  return (method, params) => {
    const about = JSON.parse(readFileSync(join(userData, 'orca-runtime.json'), 'utf8')) as {
      authToken: string
      transports?: { kind: string; endpoint: string }[]
    }
    const door = about.transports?.find(
      (entry) => entry.kind === 'named-pipe' || entry.kind === 'unix'
    )
    if (!door) {
      throw new Error('Orca has no local socket')
    }
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      const socket = createConnection(door.endpoint)
      let buffer = ''
      const fail = (reason: string): void => {
        socket.destroy()
        reject(new Error(`${method}: ${reason}`))
      }
      socket.setTimeout(timeoutMs, () => fail('timed out'))
      socket.setEncoding('utf8')
      socket.on('error', (error: NodeJS.ErrnoException) => fail(error.code ?? 'socket error'))
      socket.on('close', () => reject(new Error(`${method}: closed without a reply`)))
      socket.on('connect', () =>
        socket.write(`${JSON.stringify({ id, authToken: about.authToken, method, params })}\n`)
      )
      socket.on('data', (chunk) => {
        buffer += chunk
        for (let end = buffer.indexOf('\n'); end !== -1; end = buffer.indexOf('\n')) {
          const line = buffer.slice(0, end)
          buffer = buffer.slice(end + 1)
          const reply = JSON.parse(line) as {
            id: string
            ok: boolean
            result?: unknown
            error?: { code?: string }
          }
          if (reply.id === id) {
            socket.end()
            return reply.ok
              ? resolve(reply.result)
              : reject(new Error(`${method}: ${reply.error?.code ?? 'refused'}`))
          }
        }
        if (buffer.length > REPLY_LIMIT) {
          fail('reply too large')
        }
      })
    })
  }
}

/** Without Orca's ticket there is no Claude: everything ordinary code can do still happens. */
export const noClaude: Claude = {
  room: 120_000,
  models: { small: 'none', large: 'none' },
  ask: async () => {
    throw new StopForNow('Claude is not lent to this run.')
  },
  end: async () => {}
}

/** Claude through Orca. A refusal (no subscription free, allowance used up, signed out) stops the run in plain words. */
export function claudeFromOrca(orca: OrcaCall, { ticket, models }: Lent): Claude {
  const call = (method: string, params: Record<string, unknown> = {}): Promise<Loose> =>
    orca(`knowledgeClaude.${method}`, { ticket, ...params })
  let talk: string | null = null
  const talkId = async (): Promise<string> => {
    if (!talk) {
      const started = await call('start')
      if (!started.ok) {
        throw new StopForNow(started.message)
      }
      talk = started.talkId as string
    }
    return talk
  }
  return {
    room: 120_000,
    models,
    ask: async ({ model, system, prompt }) => {
      const question = { model: models[model], system, prompt }
      let id = await talkId()
      let asked = await call('ask', { talkId: id, ...question })
      if (asked.refused && !(asked.again > Date.now())) {
        // Orca ends a talk nobody asked about for a minute. A new one says in plain words when there is a real reason.
        talk = null
        id = await talkId()
        asked = await call('ask', { talkId: id, ...question })
      }
      if (asked.refused) {
        talk = null
        throw new StopForNow(asked.refused)
      }
      let text = ''
      for (let after = 0; ;) {
        const part = await call('read', { talkId: id, replyId: asked.replyId, after })
        text += part.text
        after = part.next
        if (part.error) {
          if (part.error.plain) {
            talk = null
            throw new StopForNow(part.error.message)
          }
          throw new Error(part.error.message)
        }
        if (part.done) {
          const use = part.use ?? {}
          return {
            text,
            tokensIn: use.tokensIn ?? Math.ceil((system.length + prompt.length) / 3.5),
            tokensOut: use.tokensOut ?? Math.ceil(text.length / 3.5),
            weekPercent: use.weekPercent ?? null
          }
        }
      }
    },
    end: async () => {
      const id = talk
      talk = null
      if (id) {
        await call('end', { talkId: id }).catch(() => {})
      }
    }
  }
}

/** What a day may take: more in the first nights, while the past is read in, and less afterwards. */
export type DailyTokens = { firstNights: number; first: number; later: number }

/** Today's limit. A day counts as one of the first only when Claude was used on it. */
export function limitToday(
  state: WorkerState,
  { firstNights, first, later }: DailyTokens,
  now = new Date()
): number {
  const day = now.toLocaleDateString('sv')
  const days: string[] = JSON.parse(state.mark('claude:days') ?? '[]')
  if (!days.includes(day) && days.length < firstNights) {
    days.push(day)
    state.setMark('claude:days', JSON.stringify(days))
  }
  return days.includes(day) ? first : later
}

/** Adds to what this worker used today and says how much that is. */
export function spentToday(state: WorkerState, tokens: number, now = new Date()): number {
  const day = now.toLocaleDateString('sv')
  const [last, used] = (state.mark('claude:today') ?? ' 0').split(' ')
  const sum = (last === day ? Number(used) : 0) + tokens
  state.setMark('claude:today', `${day} ${sum}`)
  return sum
}

/** Every call is entered in the engine's daily book; the run stops at the day's limit and at a high week figure. */
export function withBudget(
  claude: Claude,
  engine: Engine,
  limits: {
    stopAtWeekPercent: number
    tokensToday: () => number
    spend: (tokens: number) => number
  },
  onUse: (answer: ClaudeAnswer, today: { used: number; left: number }) => void
): Claude {
  let left: number | null = null
  let week = 0
  const book = async (
    model: 'small' | 'large',
    tokensIn: number,
    tokensOut: number
  ): Promise<{ used: number; left: number }> => {
    const today = await engine.call('work.use', {
      model: claude.models[model],
      tokensIn,
      tokensOut
    })
    const used = limits.spend(tokensIn + tokensOut)
    left = today.stop ? 0 : Math.max(0, Math.min(today.left, limits.tokensToday() - used))
    return { used, left }
  }
  return {
    ...claude,
    ask: async (request) => {
      if (claude === noClaude) {
        return claude.ask(request)
      }
      if (left === null) {
        await book(request.model, 0, 0)
      }
      if (week >= limits.stopAtWeekPercent) {
        throw new StopForNow(`The subscription's week is ${Math.round(week)} percent used.`)
      }
      // Asked before the call, not after: a large prompt may not carry the day over its limit.
      if ((request.system.length + request.prompt.length) / 3.5 + 1500 > left!) {
        throw new StopForNow('The daily limit is reached.')
      }
      const answer = await claude.ask(request)
      week = answer.weekPercent ?? week
      onUse(answer, await book(request.model, answer.tokensIn, answer.tokensOut))
      return answer
    }
  }
}

/** The JSON lines of an answer; anything that is not one is passed over. */
export function jsonLines(text: string): Record<string, Loose>[] {
  const lines: Record<string, Loose>[] = []
  for (const line of text.split('\n')) {
    const found = /\{.*\}/.exec(line)?.[0]
    if (found) {
      try {
        lines.push(JSON.parse(found) as Record<string, Loose>)
      } catch {
        // A broken line is one lost fact, never a lost night.
      }
    }
  }
  return lines
}
