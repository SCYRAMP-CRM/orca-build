import { expect, it } from 'vitest'
import type {
  AgentJournalMessageItem,
  AgentJournalSubmission
} from '../../../shared/agent-session/journal/agent-session-journal-types'
import { AGENT_JOURNAL_THREAD_SCOPE } from '../../../shared/agent-session/journal/agent-session-journal-types'
import type { AgentJournalCallLine } from '../../../shared/agent-session/journal/agent-journal-spoken'
import type { AgentSessionHandoverContext } from './host/structured-agent-session-host-types'
import { structuredAgentSessionRideAlong } from './structured-agent-session-ride-along'

const CALL: AgentJournalCallLine[] = [
  { who: 'owner', text: 'make it taller' },
  { who: 'voice', text: 'Right, taller.' }
]
const words = (
  text: string,
  more: Partial<AgentJournalMessageItem> = {}
): AgentJournalMessageItem => ({
  kind: 'message',
  role: 'user',
  blocks: [{ type: 'text', text }],
  ...more
})

function chat(unsent = { lines: CALL, upTo: 50 }, failRead = false) {
  const told: number[] = []
  const callLines = {
    unsent: async () => {
      if (failRead) {
        throw new Error('disk')
      }
      return told.length > 0 ? { lines: [], upTo: told.at(-1)! } : unsent
    },
    told: async (_id: string, upTo: number) => {
      told.push(upTo)
    }
  }
  return {
    told,
    send: async (body: AgentJournalMessageItem, { taken = true } = {}) => {
      const ride = structuredAgentSessionRideAlong(
        {
          sessionId: 's1',
          journal: {
            appendItem: async () => {},
            reads: { automationResultNotes: async () => ({ items: [], submissions: [] }) }
          } as unknown as AgentSessionHandoverContext['journal'],
          callLines
        },
        { clientMessageId: 'm', source: { kind: 'user' } } as AgentJournalSubmission,
        body
      )
      await ride.claim(1, AGENT_JOURNAL_THREAD_SCOPE)
      const outgoing = ride.outgoing(body)
      if (taken) {
        await ride.taken(1)
      }
      return outgoing.blocks.map((block) => (block.type === 'text' ? block.text : '')).join('\n')
    }
  }
}

it('a typed message carries what was said in the call since the chat last heard, once', async () => {
  const bot = chat()
  const first = await bot.send(words('and add a lift'))
  expect(first).toContain('They said: make it taller')
  expect(first).toContain('You said: Right, taller.')
  expect(first).not.toContain('aloud')
  expect(first.endsWith('and add a lift')).toBe(true)
  expect(bot.told).toEqual([50])
  expect(await bot.send(words('thanks'))).toBe('thanks')
})

it('a spoken message carries them in its own note, and what the voice service sent with it stands', async () => {
  const bot = chat()
  const heard = await bot.send(words('and a lift', { spoken: {} }))
  expect(heard).toContain('aloud')
  expect(heard).toContain('They said: make it taller')
  const own = chat()
  const sent = await own.send(
    words('and a lift', { spoken: { call: [{ who: 'owner', text: 'its own copy' }] } })
  )
  expect(sent).toContain('its own copy')
  expect(sent).not.toContain('make it taller')
  expect(own.told).toEqual([50])
})

it('a refused send leaves the lines for the next one; mail and a failing read never hold a message back', async () => {
  const bot = chat()
  await bot.send(words('x'), { taken: false })
  expect(bot.told).toEqual([])
  expect(await bot.send(words('y'))).toContain('make it taller')
  const mail = await chat().send(
    words('report', { from: { kind: 'agent', senders: [], orchestration: null } })
  )
  expect(mail).toBe('report')
  expect(await chat(undefined, true).send(words('still goes'))).toBe('still goes')
})

it("a colleague's message in a shared chat carries none of the owner's call lines; the owner's own does, typed at the host or on their own device", async () => {
  const colleague = chat()
  expect(
    await colleague.send(
      words('hello', { typedBy: { by: 'device', deviceId: 'd2', accountId: 'other', own: false } })
    )
  ).toBe('hello')
  expect(colleague.told).toEqual([])
  for (const typedBy of [
    { by: 'host' },
    { by: 'device', deviceId: 'd1', accountId: 'me', own: true },
    { by: 'device', deviceId: 'd3' }
  ] as const) {
    expect(await chat().send(words('and a lift', { typedBy }))).toContain(
      'They said: make it taller'
    )
  }
  expect(
    await chat().send(words('from the agent cli', { typedBy: { by: 'agent', deviceId: 'd9' } }))
  ).toBe('from the agent cli')
})

it('what rides along is never stored with the message: its spoken part stays as it was sent, so a colleague reading the chat gets no call lines', async () => {
  const body = words('and a lift', { spoken: {} })
  await chat().send(body)
  expect(body.spoken).toEqual({})
  expect(JSON.stringify(body)).not.toContain('make it taller')
  const typed = words('typed only')
  await chat().send(typed)
  expect(JSON.stringify(typed)).not.toContain('make it taller')
})

// Item 357: the voice service sends over the local socket, which stamps its message as an agent's.
const FROM_VOICE = { typedBy: { by: 'agent' as const }, spoken: {} }

it("a job the voice sends carries the call's lines with it, and the next typed message does not repeat them", async () => {
  const bot = chat()
  const job = await bot.send(words('do all the things I said in this call', FROM_VOICE))
  expect(job).toContain('They said: make it taller')
  expect(job).toContain('You said: Right, taller.')
  expect(await bot.send(words('thanks', { typedBy: { by: 'host' } }))).toBe('thanks')
})

it('a call with nothing untold adds no lines, and an agent on this computer without the spoken mark gets none', async () => {
  const empty = await chat({ lines: [], upTo: 0 }).send(words('go', FROM_VOICE))
  expect(empty).not.toContain('Said in the call')
  const cli = chat()
  expect(await cli.send(words('from a tool', { typedBy: { by: 'agent' } }))).toBe('from a tool')
  expect(cli.told).toEqual([])
})
