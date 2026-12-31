// `assistant_chats` and `assistant_chat_access`: what the Assistant may see of the owner's open
// chats, and changing their access when the owner asks. Every change is written down first.
import { promises as fsp } from 'node:fs'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { StructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-host'
import {
  endRunningClaudePass,
  passRunningClaudeReply
} from '../../claude/structured/permissions/claude-owner-access-pass'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { requireStructuredHost } from '../bot-structured-host'
import { writeChatAccess } from './assistant-chat-access-write'
import type { AssistantTreeContext } from './assistant-tree'
import { loadAssistantTreeContext } from './assistant-context'
import { noteChosenAccess } from './assistant-job-permissions'
import { chatJudge, type OpenChat, openChatIds } from './assistant-open-chats'
import { allowWaitingCard, readWaitingCards, type WaitingCard } from './assistant-waiting-cards'

export const ASSISTANT_ACCESS_LOG = 'assistant-chat-access.jsonl'
const LIST_LIMIT = 200

export type ChatAccess = 'full' | 'ask'

const accessName = (mode: string | undefined): string =>
  mode === 'full-access' ? 'full' : (mode ?? 'not set')

/** What is waiting, in words the Assistant can pass on. Allow cards are what Full access answers. */
function waitingOf(cards: readonly WaitingCard[]): Record<string, unknown> | undefined {
  if (cards.length === 0) {
    return undefined
  }
  const titles = (kind: WaitingCard['kind']) =>
    cards.filter((card) => card.kind === kind).map((card) => card.title)
  const list = {
    allow: titles('allow'),
    question: titles('question'),
    plan: titles('plan'),
    other: titles('other')
  }
  return Object.fromEntries(Object.entries(list).filter(([, values]) => values.length > 0))
}

const describe = (chat: OpenChat) => ({
  chat: chat.id,
  name: chat.name,
  bot: chat.bot,
  kind: chat.kind,
  agent: chat.record.provider
})

export async function listAssistantChats(runtime: OrcaRuntimeService) {
  const host = await requireStructuredHost(runtime)
  const judge = chatJudge(runtime, host, await loadAssistantTreeContext(runtime))
  let others = 0
  const rows: (ReturnType<typeof describe> & Record<string, unknown>)[] = []
  for (const sessionId of openChatIds(host)) {
    const judged = judge(sessionId)
    others += judged.kind === 'other-person' ? 1 : 0
    if (judged.kind !== 'owners') {
      continue
    }
    const { chat } = judged
    const { cards, busy } = await readWaitingCards(host, sessionId)
    const waiting = waitingOf(cards)
    rows.push({
      ...describe(chat),
      access: accessName(chat.record.permissionMode),
      busy,
      ...(waiting ? { waiting } : {}),
      at: chat.record.updatedAt
    })
  }
  const sorted = rows.toSorted(
    (a, b) => Number('waiting' in b) - Number('waiting' in a) || Number(b.at) - Number(a.at)
  )
  return {
    chats: sorted.slice(0, LIST_LIMIT),
    ...(sorted.length > LIST_LIMIT ? { notListed: sorted.length - LIST_LIMIT } : {}),
    ...(others > 0 ? { otherPeople: `${others} chats of other people, not shown` } : {})
  }
}

async function writeDown(entry: Record<string, unknown>): Promise<void> {
  const directory = getAppEnvironment().getPath('userData')
  await fsp.mkdir(directory, { recursive: true })
  await fsp.appendFile(
    join(directory, ASSISTANT_ACCESS_LOG),
    `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`,
    'utf8'
  )
}

type Target = { chat: OpenChat } | { refused: string; asked: string }

const bare = (id: string): string => id.trim().replace(/^(orca_session_id:|chat:)/, '')

/** The chats an answer is about: each open chat for "all", else each id given, refused with why. */
function targetsOf(
  runtime: OrcaRuntimeService,
  host: StructuredAgentSessionHost,
  chats: 'all' | readonly string[],
  tree: AssistantTreeContext
): { targets: Target[]; others: number } {
  const judge = chatJudge(runtime, host, tree)
  const open = [...openChatIds(host)].map((sessionId) => ({ sessionId, judged: judge(sessionId) }))
  const others = open.filter((entry) => entry.judged.kind === 'other-person').length
  const owners = open.flatMap((entry) =>
    entry.judged.kind === 'owners' ? [entry.judged.chat] : []
  )
  if (chats === 'all') {
    return { targets: owners.map((chat) => ({ chat })), others }
  }
  const targets = [...new Set(chats.map(bare))].map((asked): Target => {
    const chat = owners.find((entry) => entry.id === asked || entry.sessionId === asked)
    if (chat) {
      return { chat }
    }
    const judged =
      open.find((entry) => entry.sessionId === asked)?.judged ??
      (host.deps.store.getRecord(asked) ? judge(asked) : undefined)
    const refused =
      judged?.kind === 'refused'
        ? judged.why
        : judged?.kind === 'other-person'
          ? 'It is another person’s chat.'
          : judged?.kind === 'owners'
            ? 'It is closed.'
            : 'No open chat has this id on this computer. A terminal job and a chat on a paired computer cannot be changed here.'
    return { refused, asked }
  })
  return { targets, others: 0 }
}

export async function setAssistantChatAccess(
  runtime: OrcaRuntimeService,
  assistantSessionId: string,
  input: { chats: 'all' | readonly string[]; access: ChatAccess }
) {
  const host = await requireStructuredHost(runtime)
  const tree = await loadAssistantTreeContext(runtime)
  const { targets, others } = targetsOf(runtime, host, input.chats, tree)
  const mode = input.access === 'full' ? 'full-access' : 'ask'
  const caller = `assistant-access:${assistantSessionId}`
  const changed: Record<string, unknown>[] = []
  const already: Record<string, unknown>[] = []
  const notChanged: Record<string, unknown>[] = []

  for (const target of targets) {
    if ('refused' in target) {
      notChanged.push({ chat: target.asked, why: target.refused })
      continue
    }
    const { chat } = target
    const { sessionId, record } = chat
    const refuse = (why: string) => notChanged.push({ ...describe(chat), why })
    if (chat.kind === 'assistant') {
      refuse('The Assistant chat’s own access is only picked by hand, in that chat.')
      continue
    }
    if (record.provider !== 'claude' && record.provider !== 'codex') {
      refuse('Only Claude and Codex chats can be changed here.')
      continue
    }
    try {
      const before = record.permissionMode
      const { cards, busy } = await readWaitingCards(host, sessionId)
      const allow =
        mode === 'full-access' ? cards.flatMap((card) => (card.kind === 'allow' ? [card] : [])) : []
      const log = { chat: chat.id, name: chat.name, askedIn: assistantSessionId }
      // The owner chose it, so Orca's own rule for the Assistant's jobs leaves it from here on.
      // Noted first: a choice that cannot be kept changes nothing.
      await noteChosenAccess(runtime, sessionId, 'owner-through-assistant')
      if (before !== mode) {
        await writeDown({ ...log, from: before ?? null, to: mode })
        const why = await writeChatAccess(host, sessionId, mode, caller)
        if (why !== null) {
          await writeDown({ ...log, from: before ?? null, to: mode, notChanged: why })
          refuse(why)
          continue
        }
      }
      const fence = host.deps.store.getRecord(sessionId)?.lease.runtimeFence
      if (mode === 'full-access' && record.provider === 'claude' && fence !== undefined) {
        passRunningClaudeReply(sessionId, fence)
      } else {
        endRunningClaudePass(sessionId)
      }
      let through = 0
      for (const card of allow) {
        through += (await allowWaitingCard(host, sessionId, card, caller)) ? 1 : 0
      }
      if (through > 0) {
        await writeDown({ ...log, cardsLetThrough: through })
      }
      const left = waitingOf(
        mode === 'full-access' ? cards.filter((card) => card.kind !== 'allow') : cards
      )
      const notes = [
        ...(through < allow.length
          ? ['A card could not be let through; it may already be answered.']
          : []),
        ...(busy && mode === 'ask'
          ? [
              'A reply is running and may finish with the old access; Ask holds from its next message.'
            ]
          : []),
        ...(busy && mode === 'full-access' && record.provider === 'codex'
          ? ['A reply is running: more cards may come until its next message.']
          : []),
        ...(busy && mode === 'full-access' && record.options?.interactionMode === 'plan'
          ? ['It is planning: cards may still come until its next message.']
          : [])
      ]
      const entry = {
        ...describe(chat),
        from: accessName(before),
        to: input.access,
        ...(through > 0 ? { allowCardsLetThrough: through } : {}),
        ...(left ? { stillWaiting: left } : {}),
        ...(notes.length > 0 ? { note: notes.join(' ') } : {})
      }
      ;(before === mode ? already : changed).push(entry)
    } catch (error) {
      console.warn('[assistant] could not change the access of a chat', sessionId, error)
      refuse(error instanceof Error ? error.message : 'It could not be changed.')
    }
  }
  return {
    access: input.access,
    changed,
    alreadyHad: already,
    notChanged,
    ...(others > 0 ? { otherPeople: `${others} chats of other people, not touched` } : {})
  }
}
