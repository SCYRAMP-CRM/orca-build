// A chat shared with a colleague, with the real store of call lines (item 357): the owner calls, then the colleague writes. Neither what
// goes to the agent for the colleague's message nor what the colleague's page is given may hold a line of the call.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ folder: '' }))
vi.mock('../../orca-profiles/profile-storage-paths', () => ({
  getProfileUserDataPath: () => state.folder
}))

import type {
  AgentJournalMessageItem,
  AgentJournalSubmission
} from '../../../shared/agent-session/journal/agent-session-journal-types'
import { AGENT_JOURNAL_THREAD_SCOPE } from '../../../shared/agent-session/journal/agent-session-journal-types'
import { nativeChatMessageSenderFields } from '../../../shared/native-chat-message-sender-fields'
import { CHAT_VOICE_LINES_METHODS } from '../../runtime/rpc/methods/structured-sessions/history/chat-voice-lines-methods'
import { appendChatVoiceLines } from '../chat-voice-lines/chat-voice-lines-store'
import type { AgentSessionHandoverContext } from './host/structured-agent-session-host-types'
import { structuredAgentSessionRideAlong } from './structured-agent-session-ride-along'

const SESSION = '11111111-1111-4111-8111-111111111111'
const SECRET_OWNER = 'the owner said a secret roof colour'
const SECRET_VOICE = 'the voice answered about the secret roof'

beforeEach(async () => {
  state.folder = await mkdtemp(join(tmpdir(), 'ride-along-colleague-'))
  await appendChatVoiceLines(state.folder, SESSION, [
    { who: 'you', text: SECRET_OWNER, at: 10 },
    { who: 'voice', text: SECRET_VOICE, at: 11 }
  ])
})
afterEach(async () => {
  await rm(state.folder, { recursive: true, force: true })
})

const words = (
  text: string,
  more: Partial<AgentJournalMessageItem> = {}
): AgentJournalMessageItem => ({
  kind: 'message',
  role: 'user',
  blocks: [{ type: 'text', text }],
  ...more
})

/** One send through the real ride-along with the real store; returns what the agent is given. */
async function send(body: AgentJournalMessageItem): Promise<string> {
  const ride = structuredAgentSessionRideAlong(
    {
      sessionId: SESSION,
      journal: {
        appendItem: async () => {},
        reads: { automationResultNotes: async () => ({ items: [], submissions: [] }) }
      } as unknown as AgentSessionHandoverContext['journal']
    },
    { clientMessageId: 'm', source: { kind: 'user' } } as AgentJournalSubmission,
    body
  )
  await ride.claim(1, AGENT_JOURNAL_THREAD_SCOPE)
  const outgoing = ride.outgoing(body)
  await ride.taken(1)
  return JSON.stringify(outgoing)
}

const colleague = { by: 'device', deviceId: 'd2', accountId: 'other', own: false } as const

it("the owner's call, then a colleague's message: the agent's copy and the colleague's page hold no call line, and the owner's next message still gets them", async () => {
  const body = words('please add a lift', { typedBy: colleague })
  const toAgent = await send(body)
  expect(toAgent).toContain('please add a lift')
  expect(toAgent).not.toContain(SECRET_OWNER)
  expect(toAgent).not.toContain(SECRET_VOICE)
  expect(toAgent).not.toContain('Said in the call')
  // what the colleague's page is given for any message: sender fields only, and the stored body
  expect(JSON.stringify(nativeChatMessageSenderFields(body, 'user'))).not.toContain('secret')
  expect(JSON.stringify(body)).not.toContain('secret')
  // the lines were not used up by the colleague's message
  const owners = await send(words('and a balcony', { typedBy: { by: 'host' } }))
  expect(owners).toContain(SECRET_OWNER)
  expect(owners).toContain(SECRET_VOICE)
  // and are told once
  expect(await send(words('thanks', { typedBy: { by: 'host' } }))).not.toContain(SECRET_OWNER)
})

it("the owner's spoken message in a shared chat shows the page only that it was spoken", async () => {
  const body = words('make it taller', { spoken: {}, typedBy: { by: 'host' } })
  const toAgent = await send(body)
  expect(toAgent).toContain(SECRET_OWNER)
  const page = nativeChatMessageSenderFields(body, 'user')
  expect(page.spoken).toBe(true)
  expect(JSON.stringify(page)).not.toContain('secret')
  expect(JSON.stringify(body)).not.toContain('secret')
})

it("a colleague's spoken-style message never takes the owner's lines, and an agent's message from its CLI neither", async () => {
  expect(await send(words('hello', { spoken: {}, typedBy: colleague }))).not.toContain(SECRET_OWNER)
  expect(
    await send(words('from a cli', { typedBy: { by: 'agent', deviceId: 'd9' } }))
  ).not.toContain(SECRET_OWNER)
})

it('the call lines are read and added only by the owner: both methods are not shared with a teammate', () => {
  for (const name of ['chatVoiceLines.read', 'chatVoiceLines.append']) {
    const method = CHAT_VOICE_LINES_METHODS.find((entry) => entry.name === name)!
    expect((method as unknown as { share: string }).share).toBe('not-shared')
  }
})
