// Item 357: "What did I ask you earlier?" and "What is still open?" over the WHOLE made-up chat: the owner's messages also far
// before what the voice is given, their words in earlier calls, the chat's open items; only for the chat the talk is in.
import assert from 'node:assert/strict'
import { test } from 'vitest'
import * as real from '../../voice-layer/chat_pc.generated.mjs'
import { chatKeyOf, createChatBridge } from '../../voice-layer/chat_bridge.mjs'

const app = {
  ...real,
  listVoiceChatsOf: (_bot, list, keyOf) =>
    list.map((c) => ({
      key: keyOf(c.id),
      label: c.id,
      sessionId: c.id,
      state: 'idle',
      kind: 'floor'
    }))
}
const START = 1_700_000_000_000

const message = (sequence, role, text, body = {}) => ({
  itemId: `i${sequence}`,
  revision: 1,
  sequence,
  observedAt: START + sequence * 1000,
  body: { kind: 'message', role, blocks: [{ type: 'text', text }], ...body }
})

function serverOf(items, { old = false } = {}) {
  const calls = []
  const call = async (method, params) => {
    calls.push({ method, params })
    if (method === 'bots.list') {
      return { bots: [{ id: 'bot', hostId: 'local', agent: 'claude' }] }
    }
    if (method === 'bots.chatTree') {
      return { chats: [{ id: 'a' }, { id: 'b' }] }
    }
    if (method === 'agentSession.history') {
      const rows = params.direction === 'tail' ? items.slice(-(params.limit ?? 40)) : []
      const older =
        params.direction === 'before'
          ? items.filter((i) => i.sequence < params.cursor.sequence).slice(-params.limit)
          : rows
      return {
        ok: true,
        page: {
          sessionId: params.sessionId,
          epoch: 'e',
          fence: 1,
          direction: params.direction,
          items: older,
          removedItemIds: [],
          submissions: [],
          window: {
            oldest: older[0] ? { epoch: 'e', sequence: older[0].sequence } : null,
            newest: { epoch: 'e', sequence: items.at(-1).sequence },
            nextCursor: { epoch: 'e', sequence: items.at(-1).sequence }
          },
          hasOlder: older[0] ? older[0].sequence > items[0].sequence : false,
          hasNewer: false
        }
      }
    }
    if (method === 'chatVoiceLines.read' && !old) {
      return {
        lines: [
          { who: 'you', text: 'what would the lift quote be', at: (START + 500_000) / 1000 },
          { who: 'voice', text: 'the voice answered', at: (START + 501_000) / 1000 },
          { who: 'you', text: 'deleted words', at: (START + 502_000) / 1000, gone: true }
        ]
      }
    }
    if (method === 'bots.items.list') {
      return { items: [{ title: 'Sign the drawings', status: 'needs_you', chat: { id: 'a' } }] }
    }
    if (method === 'status.get') {
      return { capabilities: [] }
    }
    throw new Error('unknown')
  }
  return { call, calls }
}

// Long answers push the oldest messages out of what the voice is given.
const chat = [
  message(1, 'user', 'The plot size is 4,312 square feet.'),
  message(2, 'user', 'A colleague wrote this.', { typedBy: { by: 'device', own: false } }),
  message(3, 'user', 'Another agent wrote this.', { from: { kind: 'agent' } }),
  ...Array.from({ length: 60 }, (_, i) =>
    message(i + 4, i % 2 ? 'user' : 'assistant', `filler ${i} ${'x'.repeat(2500)}`)
  )
]

async function open(server) {
  const bridge = createChatBridge({ call: server.call, app, pollMs: 40, listMs: 5000 })
  const talk = await bridge.open(chatKeyOf('a'))
  await new Promise((done) => setTimeout(done, 200))
  return { bridge, talk }
}

test('their own requests over the whole chat, with the words of earlier calls, and nobody else’s', async () => {
  const server = serverOf(chat)
  const { bridge, talk } = await open(server)
  const answer = await bridge.recall(talk.talkId, chatKeyOf('a'), '', 5, { what: 'asked' })
  const texts = answer.asked.messages.map((m) => m.text)
  assert.equal(texts[0], 'The plot size is 4,312 square feet.')
  assert.ok(!texts.some((t) => /colleague|Another agent/.test(t)))
  assert.deepEqual(
    answer.said.map((s) => s.text),
    ['what would the lift quote be']
  )
  const since = await bridge.recall(talk.talkId, chatKeyOf('a'), '', 5, {
    what: 'asked',
    since: START + 400_000
  })
  assert.deepEqual([since.asked.messages.length, since.said.length], [0, 1])
  await assert.rejects(
    bridge.recall(talk.talkId, chatKeyOf('b'), '', 5, { what: 'asked' }),
    (e) => e.status === 403
  )
  bridge.close(talk.talkId)
})

test('the open items are asked for this chat only; a server without call lines says they could not be read', async () => {
  const server = serverOf(chat, { old: true })
  const { bridge, talk } = await open(server)
  const answer = await bridge.recall(talk.talkId, chatKeyOf('a'), '', 5, { what: 'open' })
  assert.deepEqual(answer.items, [{ title: 'Sign the drawings', status: 'needs_you' }])
  assert.deepEqual(server.calls.find((c) => c.method === 'bots.items.list').params, {
    botId: 'bot',
    chat: 'a',
    limit: 20
  })
  assert.equal(
    (await bridge.recall(talk.talkId, chatKeyOf('a'), '', 5, { what: 'asked' })).said,
    null
  )
  bridge.close(talk.talkId)
})
