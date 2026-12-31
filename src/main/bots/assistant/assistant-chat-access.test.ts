import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { assistantFixture } from '../../../shared/bots/assistant-test-fixture'

const world = vi.hoisted(() => {
  type Record_ = {
    sessionId: string
    provider: string
    permissionMode?: string
    conversationName?: string
    location: { executionHostId: string; workspaceId: string }
    lease: { runtimeFence: number }
    updatedAt: number
    options?: { interactionMode?: string }
  }
  type Turn = { running: boolean; messages: object[] }
  const state: {
    userData: string
    records: Map<string, Record_>
    open: Set<string>
    closed: Set<string>
    busy: Set<string>
    prompts: Map<string, unknown[]>
    roles: Map<string, string>
    otherHomes: Set<string>
    workers: Map<string, string>
    written: { sessionId: string; value: string; callerKey: string }[]
    /** The Assistant chat's running turn: what opened it, then what was steered into it. */
    turn: Turn | null
    allowed: { sessionId: string; itemId: string; optionId: string }[]
    refuseWrite: Set<string>
  } = {
    userData: '',
    records: new Map<string, Record_>(),
    open: new Set<string>(),
    closed: new Set<string>(),
    busy: new Set<string>(),
    prompts: new Map<string, unknown[]>(),
    roles: new Map<string, string>(),
    otherHomes: new Set<string>(),
    workers: new Map<string, string>(),
    written: [],
    turn: null,
    allowed: [],
    refuseWrite: new Set<string>()
  }
  const store = {
    getRecord: (id: string) => state.records.get(id),
    getConversation: (id: string) =>
      state.records.has(id)
        ? { sessionId: id, currentFence: state.records.get(id)?.lease.runtimeFence }
        : undefined,
    listVisibleSessionIds: () => [...state.open],
    listBackgroundSessionIds: (): string[] => [],
    isSessionUnreadable: () => false,
    listConversations: () => [...state.records.values()],
    listRecords: () => [...state.records.values()],
    readOnly: false,
    replaceSavedPermissionModes: async (next: ReadonlyMap<string, string>) => {
      for (const [sessionId, mode] of next) {
        state.records.get(sessionId)!.permissionMode = mode
      }
    },
    deletedChats: { hasSession: () => false }
  }
  const host = {
    deps: { store },
    journalReads: async () => ({
      operationWindow: async () => {
        const said = (state.turn?.messages ?? []).map((message, index) => ({
          itemId: `message-${index}`,
          sequence: index === 0 ? 1 : index + 2,
          ...(index === 0 || 'unplaced' in message
            ? {}
            : { turnScope: { kind: 'turn', turnItemId: 'turn' } }),
          body: { kind: 'message', role: 'user', blocks: [], ...message }
        }))
        const record = {
          itemId: 'turn',
          sequence: 2,
          body: {
            kind: 'turn',
            turnId: 't',
            userItemId: 'message-0',
            state: state.turn?.running ? 'running' : 'completed',
            startedAt: 1
          }
        }
        const items = state.turn ? [...said.slice(0, 1), record, ...said.slice(1)] : []
        return { snapshot: { items, submissions: [] } }
      }
    }),
    mutations: {
      setOption: async (
        caller: { callerKey: string },
        input: { envelope: { sessionId: string }; value: string }
      ) => {
        const { sessionId } = input.envelope
        if (state.refuseWrite.has(sessionId)) {
          return { ok: false, refusal: { message: 'The chat is busy switching.' } }
        }
        state.records.get(sessionId)!.permissionMode = input.value
        state.written.push({ sessionId, value: input.value, callerKey: caller.callerKey })
        return { ok: true }
      }
    },
    currentWork: async (id: string) => ({
      actionablePrompts: () => state.prompts.get(id) ?? [],
      working: () => state.busy.has(id)
    }),
    respondToPrompt: async (
      _caller: unknown,
      input: { envelope: { sessionId: string }; itemId: string; optionId: string }
    ) => {
      state.allowed.push({
        sessionId: input.envelope.sessionId,
        itemId: input.itemId,
        optionId: input.optionId
      })
      return { ok: true }
    }
  }
  return { state, host }
})

vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => world.state.userData }),
  hasAppEnvironment: () => true
}))
vi.mock('../bot-structured-host', () => ({ requireStructuredHost: async () => world.host }))
vi.mock('../../native-chat/agent-session-wire/host/structured-agent-session-registry', () => ({
  getStructuredAgentSessionHost: () => world.host
}))
vi.mock('../bot-conversation-acts-for', () => ({ readBotConversationActsFor: () => undefined }))
vi.mock('./assistant-context', () => ({
  treeReaderOf: () => ({}),
  pendingFree: new Set<string>(),
  loadAssistantTreeContext: async () => ({
    canonical: (id: string) => id,
    reader: {
      dispatchOfSession: (id: string) =>
        world.state.workers.has(id) ? { id, creator_orca_session_id: null } : undefined
    }
  })
}))
vi.mock('../../runtime/orchestration/db/dispatch-context/dispatch-starters', () => ({
  readDispatchStarters: (_db: unknown, ids: string[]) =>
    new Map(ids.map((id) => [id, world.state.workers.get(id)]))
}))
vi.mock('./assistant-tree', () => ({
  assistantRole: (_tree: unknown, id: string) => world.state.roles.get(id) ?? null,
  isAssistantChatSession: (_tree: unknown, id: string) => world.state.roles.get(id) === 'assistant',
  isAssistantSpawned: (_tree: unknown, id: string) => world.state.workers.has(id)
}))
vi.mock('../bot-assistant-settings', () => ({
  loadAssistantSettings: async () => ({ holdJobs: false })
}))
vi.mock('./assistant-book', () => ({
  loadAssistantBook: async () => ({ instances: [], free: [] })
}))
vi.mock('../../../shared/bots/bot-home-of', () => ({
  botHomeOfSession: (_bot: unknown, id: string) =>
    world.state.otherHomes.has(id) ? 'teammate' : null
}))

import {
  runningClaudePassAllows,
  endRunningClaudePass
} from '../../claude/structured/permissions/claude-owner-access-pass'
import { ASSISTANT_ACCESS_LOG, listAssistantChats } from './assistant-chat-access'
import { moveAssistantJobsToFullAccess } from './assistant-job-permissions'
import {
  changeChatAccessForOwner,
  NOT_THE_ASSISTANTS_TOOL,
  NOT_THE_OWNERS_TURN
} from './assistant-chat-access-gate'
import type { OwnerTurnMessage } from './assistant-owner-turn'
import { mintAssistantToolKey } from './assistant-tool-key'

const runtime = assistantFixture<Parameters<typeof listAssistantChats>[0]>({
  bots: {
    list: () => [
      { name: 'Lead Bot', folderWorkspaceId: 'home', assistantChat: { sessionId: 'assistant' } }
    ]
  },
  getOrchestrationDb: () => ({
    getDispatchContextById: () => undefined,
    getTask: () => ({ task_title: 'Fix the invoice page' })
  })
})

const userData = mkdtempSync(join(tmpdir(), 'assistant-chat-access-'))
afterAll(() => rmSync(userData, { recursive: true, force: true }))

function chat(
  sessionId: string,
  over: Partial<{ provider: string; mode: string; host: string; at: number }> = {}
): void {
  world.state.records.set(sessionId, {
    sessionId,
    provider: over.provider ?? 'claude',
    permissionMode: over.mode ?? 'ask',
    conversationName: sessionId,
    location: { executionHostId: over.host ?? 'local', workspaceId: 'ws' },
    lease: { runtimeFence: 4 },
    updatedAt: over.at ?? 1
  })
  world.state.open.add(sessionId)
}

const approval = (itemId: string, extra: Record<string, unknown> = {}) => ({
  itemId,
  revision: 2,
  body: {
    kind: 'approval',
    title: 'Run a command',
    toolName: 'Bash',
    resolution: { state: 'pending' },
    options: [
      { id: 'once', label: 'Allow once', intent: 'allow_once' },
      { id: 'no', label: 'Deny', intent: 'reject_once' }
    ],
    ...extra
  }
})

const byOwner: OwnerTurnMessage = { typedBy: { by: 'host' } }
const turnOf = (...messages: OwnerTurnMessage[]) => {
  world.state.turn = { running: true, messages }
}
let key = ''
const set = (chats: 'all' | string[], access: 'full' | 'ask' = 'full', toolKey = key) =>
  changeChatAccessForOwner(runtime, { callerSessionId: 'assistant', toolKey, chats, access })
const log = (): Record<string, unknown>[] =>
  readFileSync(join(userData, ASSISTANT_ACCESS_LOG), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
const mode = (id: string) => world.state.records.get(id)?.permissionMode

beforeEach(async () => {
  const { state } = world
  state.userData = userData
  rmSync(join(userData, ASSISTANT_ACCESS_LOG), { force: true })
  rmSync(join(userData, 'assistant-job-permissions.json'), { force: true })
  state.records.clear()
  state.open.clear()
  state.busy.clear()
  state.prompts.clear()
  state.roles.clear()
  state.otherHomes.clear()
  state.workers.clear()
  state.refuseWrite.clear()
  state.written = []
  state.allowed = []
  chat('assistant')
  state.roles.set('assistant', 'assistant')
  chat('orders', { at: 3 })
  chat('leads', { mode: 'full-access', at: 2 })
  turnOf(byOwner)
  endRunningClaudePass('orders')
  key = await mintAssistantToolKey('assistant')
})

describe('who may change access', () => {
  it('refuses a copied chat id with no key, a wrong key or another chat’s key', async () => {
    for (const toolKey of ['', 'nonsense', await mintAssistantToolKey('orders')]) {
      await expect(set(['orders'], 'full', toolKey)).rejects.toThrow(NOT_THE_ASSISTANTS_TOOL)
    }
    expect(world.state.written).toEqual([])
  })

  it.each<[string, OwnerTurnMessage]>([
    ['agent mail', { from: assistantFixture({ sessionId: 'worker' }), typedBy: { by: 'host' } }],
    ['an agent’s or a chat’s own `orca` command', { typedBy: { by: 'agent' } }],
    [
      'a report or other delivery',
      { origin: assistantFixture({ kind: 'report' }), typedBy: { by: 'host' } }
    ],
    ['an automation', { automationRun: assistantFixture({ id: 'run' }) }],
    ['a wake-up or restart with no stamp', {}],
    ['a device on another account', { typedBy: { by: 'device', deviceId: 'd', own: false } }]
  ])('refuses a turn started by %s', async (_name, message) => {
    turnOf(message)
    await expect(set('all')).rejects.toThrow(NOT_THE_OWNERS_TURN)
    expect(world.state.written).toEqual([])
  })

  it('refuses once anything else joins the owner’s turn, and after the turn ended', async () => {
    turnOf(byOwner, { typedBy: { by: 'agent' } }, byOwner)
    await expect(set(['orders'])).rejects.toThrow(NOT_THE_OWNERS_TURN)
    // Also before the journal has placed it in the turn.
    turnOf(byOwner, assistantFixture({ typedBy: { by: 'agent' }, unplaced: true }))
    await expect(set(['orders'])).rejects.toThrow(NOT_THE_OWNERS_TURN)
    world.state.turn = { running: false, messages: [byOwner] }
    await expect(set(['orders'])).rejects.toThrow(NOT_THE_OWNERS_TURN)
    world.state.turn = null
    await expect(set(['orders'])).rejects.toThrow(NOT_THE_OWNERS_TURN)
  })

  it('takes what this computer’s voice service sends as spoken', async () => {
    turnOf({ typedBy: { by: 'agent' }, spoken: assistantFixture({}) })
    await expect(set(['orders'])).resolves.toMatchObject({ changed: [{ chat: 'orders' }] })
  })

  it('takes the owner’s own phone as the owner', async () => {
    turnOf({ typedBy: { by: 'device', deviceId: 'phone' } })
    await expect(set(['orders'])).resolves.toMatchObject({ changed: [{ chat: 'orders' }] })
  })
})

describe('changing access', () => {
  it('saves it by the hand pick’s route, lets the Allow card through and writes it down', async () => {
    world.state.busy.add('orders')
    world.state.prompts.set('orders', [approval('card1')])
    const result = await set(['orders'])
    expect(result.changed).toEqual([
      expect.objectContaining({ chat: 'orders', from: 'ask', to: 'full', allowCardsLetThrough: 1 })
    ])
    expect(mode('orders')).toBe('full-access')
    expect(world.state.allowed).toEqual([
      { sessionId: 'orders', itemId: 'card1', optionId: 'once' }
    ])
    expect(log()).toEqual([
      expect.objectContaining({ chat: 'orders', from: 'ask', to: 'full-access' }),
      expect.objectContaining({ chat: 'orders', cardsLetThrough: 1 })
    ])
    expect(typeof log()[0]?.at).toBe('string')
  })

  it('never answers a question, a plan or a card only a person may answer, such as a held step', async () => {
    world.state.prompts.set('orders', [
      { itemId: 'q', revision: 1, body: { kind: 'question', question: 'Which one?' } },
      approval('ask', { toolName: 'AskUserQuestion' }),
      approval('plan', { toolName: 'ExitPlanMode' }),
      approval('held', { personOnly: true }),
      approval('mine', { personOnly: true })
    ])
    const result = await set(['orders'])
    expect(world.state.allowed).toEqual([])
    expect(result.changed[0]).toMatchObject({
      stillWaiting: {
        question: ['Which one?', 'AskUserQuestion'],
        plan: ['ExitPlanMode'],
        other: ['Bash', 'Bash']
      }
    })
  })

  it('lets the rest of the running reply pass, until the chat asks again or its agent changes', async () => {
    const notPlanning = () => false
    expect(runningClaudePassAllows('orders', notPlanning)).toBe(false)
    await set(['orders'])
    expect(runningClaudePassAllows('orders', notPlanning)).toBe(true)
    expect(runningClaudePassAllows('orders', () => true)).toBe(false)
    expect(runningClaudePassAllows('orders')).toBe(false)
    world.state.records.get('orders')!.lease.runtimeFence = 5
    expect(runningClaudePassAllows('orders', notPlanning)).toBe(false)
    await set(['orders'])
    await set(['orders'], 'ask')
    expect(runningClaudePassAllows('orders', notPlanning)).toBe(false)
  })

  it('"all" is every open chat of the owner, naming each', async () => {
    chat('closed')
    world.state.open.delete('closed')
    chat('teammate')
    world.state.otherHomes.add('teammate')
    chat('codex', { provider: 'codex' })
    chat('bot-group-1')
    chat('remote', { host: 'ssh:box' })
    const result = await set('all')
    expect(result.changed.map((entry) => entry.chat).sort()).toEqual(['codex', 'orders'])
    expect(result.alreadyHad.map((entry) => entry.chat)).toEqual(['leads'])
    expect(result.notChanged.map((entry) => entry.chat)).toEqual(['assistant'])
    expect(result.otherPeople).toBe('1 chats of other people, not touched')
    expect(world.state.written.map((entry) => entry.sessionId).sort()).toEqual(['codex', 'orders'])
    expect(mode('assistant')).toBe('ask')
    expect(mode('teammate')).toBe('ask')
    expect(mode('closed')).toBe('ask')
  })

  it('changes the owner’s worker chats and leaves another person’s', async () => {
    chat('job')
    world.state.workers.set('job', 'owner')
    delete world.state.records.get('job')!.conversationName
    world.state.prompts.set('job', [approval('job-card')])
    chat('their-job')
    world.state.workers.set('their-job', 'ravi')
    const result = await set(['job', 'their-job'])
    expect(result.changed).toEqual([
      expect.objectContaining({ chat: 'job', kind: 'worker', name: 'Fix the invoice page' })
    ])
    expect(result.notChanged).toEqual([{ chat: 'their-job', why: 'It is another person’s chat.' }])
    expect(world.state.allowed).toEqual([
      { sessionId: 'job', itemId: 'job-card', optionId: 'once' }
    ])
  })

  it('an Ask set through the Assistant on a job outlasts the move of older jobs', async () => {
    chat('job', { mode: 'full-access' })
    world.state.workers.set('job', 'owner')
    await set(['job'], 'ask')
    chat('older-job')
    world.state.workers.set('older-job', 'owner')
    await moveAssistantJobsToFullAccess(runtime, assistantFixture(world.host.deps.store))
    expect(mode('job')).toBe('ask')
    expect(mode('older-job')).toBe('full-access')
  })

  it('says why a named chat cannot be changed', async () => {
    chat('closed')
    world.state.open.delete('closed')
    chat('teammate')
    world.state.otherHomes.add('teammate')
    chat('bot-group-1')
    chat('remote', { host: 'ssh:box' })
    const result = await set(['closed', 'teammate', 'bot-group-1', 'remote', 'terminal:7'])
    expect(world.state.written).toEqual([])
    expect(Object.fromEntries(result.notChanged.map((entry) => [entry.chat, entry.why]))).toEqual({
      closed: 'It is closed.',
      teammate: 'It is another person’s chat.',
      'bot-group-1': 'It is a member of a group chat.',
      remote: 'It does not run on this computer.',
      'terminal:7': expect.stringContaining('No open chat has this id')
    })
  })

  it('sets ask back, and reports a chat that did not take the change', async () => {
    world.state.refuseWrite.add('orders')
    const refused = await set(['orders'])
    expect(refused.notChanged).toEqual([
      expect.objectContaining({ chat: 'orders', why: 'The chat is busy switching.' })
    ])
    expect(log().at(-1)).toMatchObject({ notChanged: 'The chat is busy switching.' })
    const back = await set(['orca_session_id:leads'], 'ask')
    expect(back.changed).toEqual([expect.objectContaining({ from: 'full', to: 'ask' })])
    expect(mode('leads')).toBe('ask')
  })
})

describe('the Assistant’s list of chats', () => {
  it('puts chats with a waiting card first and counts other people’s', async () => {
    chat('teammate')
    world.state.otherHomes.add('teammate')
    world.state.prompts.set('leads', [approval('card1')])
    const list = await listAssistantChats(runtime)
    expect(list.chats.map((entry) => entry.chat)).toEqual(['leads', 'orders', 'assistant'])
    expect(list.chats[0]).toMatchObject({ access: 'full', waiting: { allow: ['Bash'] } })
    expect(list.otherPeople).toBe('1 chats of other people, not shown')
  })
})
