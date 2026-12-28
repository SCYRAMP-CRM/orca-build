import { describe, expect, it } from 'vitest'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import { describeVoiceChat } from './chat-voice-directory'
import { routeVoiceCommand } from './chat-voice-routing'

const none = new Set<string>()

describe('where a voice command may go', () => {
  it('carries out a command in the chat it was said for', () => {
    expect(routeVoiceCommand({ op: 'send', chatKey: 'h:1' }, 'h:1', none)).toEqual({
      kind: 'current'
    })
  })

  it('treats a command that names no chat as for the open chat (the first service)', () => {
    expect(routeVoiceCommand({ op: 'send' }, 'h:1', none)).toEqual({ kind: 'current' })
  })

  it('sends a sentence on its way to the chat the owner began speaking in, after the move', () => {
    for (const op of ['send', 'interrupt', 'cancel_queued'] as const) {
      expect(routeVoiceCommand({ op, chatKey: 'h:1' }, 'h:2', new Set(['h:1']))).toEqual({
        kind: 'left',
        chatKey: 'h:1'
      })
    }
  })

  it('never answers a permission request or a question of a chat the talk has left', () => {
    for (const op of ['approve', 'answer'] as const) {
      expect(routeVoiceCommand({ op, chatKey: 'h:1' }, 'h:2', new Set(['h:1'])).kind).toBe(
        'refused'
      )
      expect(routeVoiceCommand({ op, chatKey: 'h:1' }, 'h:2', none).kind).toBe('refused')
    }
  })

  it('refuses a command for a chat that is neither open nor held', () => {
    expect(routeVoiceCommand({ op: 'send', chatKey: 'x:9' }, 'h:2', new Set(['h:1'])).kind).toBe(
      'refused'
    )
  })

  it('does not let a request id of one chat reach another that happens to use it', () => {
    // approve names its chat: Home 2 is open, the request was Home 1's.
    const route = routeVoiceCommand({ op: 'approve', chatKey: 'h:1' }, 'h:2', new Set(['h:1']))
    expect(route).toEqual({ kind: 'refused', error: 'That request belongs to another chat.' })
  })
})

function chat(
  over: Omit<Partial<BotChatTreeChat>, 'agentChat'> & { agentChat?: Record<string, unknown> }
): BotChatTreeChat {
  return {
    chatId: 's1',
    title: 'A chat',
    origin: 'side',
    live: 'idle',
    lastActiveAt: 1,
    unread: false,
    closed: false,
    running: [],
    runningTotal: 0,
    finished: [],
    finishedTotal: 0,
    failedTotal: 0,
    ...over,
    ...(over.agentChat
      ? { agentChat: { workspaceId: null, persisted: true, createdAt: 1, ...over.agentChat } }
      : {})
  } as BotChatTreeChat
}
const bot = { hostId: 'local', id: 'b1' }
const keyOf = (id: string) => `local:${id}`

describe('the chats the voice may go to', () => {
  it('names a Home chat by number and by the owner name in brackets', () => {
    const home = describeVoiceChat(
      bot,
      chat({
        chatId: 'h2',
        origin: 'home',
        homeDisplay: { prefix: 'Voice', ordinal: 2 },
        agentChat: {
          role: 'home',
          ordinal: 2,
          main: false,
          instanceId: 'b1',
          chatId: 'h2',
          name: 'Home 2'
        }
      }),
      keyOf
    )
    expect(home).toMatchObject({
      key: 'local:h2',
      kind: 'home',
      number: 2,
      name: 'Voice',
      label: 'Home 2 (Voice)'
    })
  })

  it('marks the main Home chat, with or without a name', () => {
    const home = describeVoiceChat(
      bot,
      chat({
        chatId: 'h1',
        origin: 'home',
        agentChat: {
          role: 'home',
          ordinal: 1,
          main: true,
          instanceId: 'b1',
          chatId: 'h1',
          name: 'Home'
        }
      }),
      keyOf
    )
    expect(home).toMatchObject({ kind: 'home', main: true, number: 1, label: 'Home 1' })
  })

  it('lists an agent’s only Home chat as Home 1, named by its owner prefix', () => {
    const only = describeVoiceChat(
      bot,
      chat({
        chatId: 'h',
        title: 'Home Chat',
        origin: 'home',
        homeDisplay: { prefix: 'Main', ordinal: 1 }
      }),
      keyOf
    )
    expect(only).toMatchObject({
      kind: 'home',
      number: 1,
      main: true,
      name: 'Main',
      label: 'Home 1 (Main)'
    })
    expect(
      describeVoiceChat(bot, chat({ chatId: 'h', title: 'Home Chat', origin: 'home' }), keyOf)
    ).toMatchObject({
      label: 'Home 1',
      main: true
    })
  })

  // Shaped as the server answers (bots.chatTree: src/main/runtime/rpc/methods/bots-chat-tree.ts, applyHomeDisplays puts the owner's
  // name on every numbered Home of the agent): Lead Bot's Homes 1, 2 and 3 and a Floor lead, each from the types in shared/bots.
  it('gives each chat its agent’s name, so two agents’ Home 1 differ', () => {
    const lead = { hostId: 'local', id: 'lead', name: 'Lead Bot' }
    const orca = { hostId: 'local', id: 'orca', name: 'Orca Bot' }
    const home = (id: string, ordinal: number, prefix: string, main: boolean, instanceId: string) =>
      chat({
        chatId: id,
        title: `Home ${ordinal}`,
        origin: 'home',
        homeDisplay: { prefix, ordinal },
        agentChat: { role: 'home', ordinal, main, instanceId, chatId: id, name: `Home ${ordinal}` }
      })
    const label = (b: typeof lead, c: ReturnType<typeof chat>) =>
      describeVoiceChat(b, c, keyOf)?.label
    expect(label(lead, home('l1', 1, 'Main', true, 'lead'))).toBe('Lead Bot, Home 1 (Main)')
    expect(label(lead, home('l2', 2, 'Voice', false, 'lead'))).toBe('Lead Bot, Home 2 (Voice)')
    expect(label(lead, home('l3', 3, 'Context Sharing', false, 'lead'))).toBe(
      'Lead Bot, Home 3 (Context Sharing)'
    )
    expect(label(orca, home('o1', 1, 'Main', true, 'orca'))).toBe('Orca Bot, Home 1 (Main)')
    expect(describeVoiceChat(lead, home('l2', 2, 'Voice', false, 'lead'), keyOf)).toMatchObject({
      agent: 'Lead Bot',
      kind: 'home',
      number: 2,
      name: 'Voice'
    })
    // an agent's only Home chat (no Agents record) is Home 1 of that agent too
    expect(
      label(
        orca,
        chat({
          chatId: 'x',
          title: 'Home Chat',
          origin: 'home',
          homeDisplay: { prefix: 'Main', ordinal: 1 }
        })
      )
    ).toBe('Orca Bot, Home 1 (Main)')
    // a Floor lead keeps its Floor's name and carries the agent for matching
    const floor = describeVoiceChat(
      lead,
      chat({
        chatId: 'f1',
        agentChat: {
          role: 'lead',
          ordinal: 1,
          main: true,
          floorId: 'f',
          floorName: 'Company',
          instanceId: 'lead',
          chatId: 'f1',
          name: 'Company · Lead'
        }
      }),
      keyOf
    )
    expect(floor).toMatchObject({ label: 'Company', agent: 'Lead Bot', kind: 'floor' })
  })

  it('lists a floor chat by its title and a plain chat by its title', () => {
    const floor = describeVoiceChat(
      bot,
      chat({
        chatId: 'f1',
        agentChat: {
          role: 'lead',
          ordinal: 1,
          main: true,
          floorId: 'f',
          floorName: 'Company',
          instanceId: 'b1',
          chatId: 'f1',
          name: 'Company · Lead'
        }
      }),
      keyOf
    )
    expect(floor).toMatchObject({ kind: 'floor', label: 'Company', floor: 'Company' })
    expect(describeVoiceChat(bot, chat({ chatId: 'c1', title: 'Fix login' }), keyOf)).toMatchObject(
      {
        kind: 'chat',
        label: 'Fix login'
      }
    )
  })

  it('leaves out closed chats, runs, workers and other people’s Homes', () => {
    expect(describeVoiceChat(bot, chat({ closed: true }), keyOf)).toBeNull()
    expect(
      describeVoiceChat(bot, chat({ run: { automationId: 'a', runId: 'r' } }), keyOf)
    ).toBeNull()
    expect(describeVoiceChat(bot, chat({ homeOf: 'Sam' }), keyOf)).toBeNull()
    expect(
      describeVoiceChat(
        bot,
        chat({
          agentChat: {
            role: 'worker',
            ordinal: 1,
            main: false,
            instanceId: 'b1',
            chatId: 's1',
            name: 'w'
          }
        }),
        keyOf
      )
    ).toBeNull()
  })

  it('reports working, needs you and idle from the tree alone', () => {
    expect(describeVoiceChat(bot, chat({ live: 'replying' }), keyOf)?.state).toBe('working')
    expect(describeVoiceChat(bot, chat({ live: 'needs-you' }), keyOf)?.state).toBe('needs you')
    expect(describeVoiceChat(bot, chat({ runningTotal: 2 }), keyOf)?.state).toBe('working')
    expect(describeVoiceChat(bot, chat({}), keyOf)?.state).toBe('idle')
  })

  it('carries nothing a chat said: no preview text reaches the list', () => {
    const entry = describeVoiceChat(bot, chat({ preview: 'private words' }), keyOf)
    expect(JSON.stringify(entry)).not.toContain('private words')
  })
})
