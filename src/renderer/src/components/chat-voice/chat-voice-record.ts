// The live record of ONE chat, as the voice reads it (item 357 part 2): every message and step the bridge has read, kept by item id,
// and shown as the entries config/voice-layer/chat_memory.py gives the voice. It is kept in memory only, for one talk and one chat.
import type {
  AgentSessionHistoryPage,
  AgentSessionLatestTurn
} from '../../../../shared/agent-session/agent-session-wire'
import type {
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { isRootAgentJournalItem } from '../../../../shared/agent-session/journal/agent-session-journal-producer'
import { redactVoiceText } from './chat-voice-redaction'
import { ownMessageKeyOf } from './chat-voice-snapshot'
import {
  OPEN_CLIP,
  RUNNING_STEPS,
  digestOf,
  isStep,
  messageTextOf,
  oneLine,
  order,
  stepWords,
  workSummary,
  weigh,
  type VoiceRecordEntry,
  type VoiceRecordView
} from './chat-voice-record-words'
import { fitToBudget } from './chat-voice-record-budget'
import { createFinder, searchTextOf, type FoundPiece } from './chat-voice-find'
import { askedByOwner } from './chat-voice-asked'

export type { FoundPiece } from './chat-voice-find'

/** Of an item read whole from the server, this much is searched. */
const WHOLE_ITEM_CHARS = 400_000

export type { VoiceRecordEntry, VoiceRecordView } from './chat-voice-record-words'
export { digestOf } from './chat-voice-record-words'

export type ChatRecord = {
  /** Takes the page of any `agentSession.history` answer: a tail, an older one, or news. */
  add: (page: AgentSessionHistoryPage) => void
  view: (unloaded?: boolean) => VoiceRecordView
  /** The raw items, in order, for the look-up. */
  items: () => AgentJournalRenderItem[]
  /** What the chat holds about some words, best first, at most 4,000 characters in all; redacted. */
  find: (words: string, limit?: number) => FoundPiece[]
  /** The owner's own messages since a time (ms), over the whole record; redacted. */
  asked: (since?: number) => ReturnType<typeof askedByOwner>
  /** An item the server holds whole (or one this record never read): searched in full, never shown as the chat's own entry. */
  supply: (item: AgentJournalRenderItem) => void
  has: (id: string) => boolean
  /** Characters held, about. */
  size: () => number
  count: () => number
}

export function createChatRecord(): ChatRecord {
  const items = new Map<string, AgentJournalRenderItem>()
  const gone = new Set<string>()
  const submissions = new Map<string, AgentJournalSubmission>()
  let latest: AgentSessionLatestTurn | null = null
  let chars = 0
  let sorted: AgentJournalRenderItem[] | null = null
  let seen: { view: VoiceRecordView; unloaded: boolean } | null = null
  const supplied = new Map<string, AgentJournalRenderItem>()
  const finder = createFinder(
    (id) => items.get(id) ?? supplied.get(id),
    (item) =>
      item.body.kind !== 'message'
        ? 'step'
        : item.body.role === 'assistant'
          ? 'you'
          : item.body.from?.kind === 'agent'
            ? 'mail'
            : 'owner'
  )

  const put = (item: AgentJournalRenderItem): void => {
    const known = items.get(item.itemId)
    if (gone.has(item.itemId) || (known && known.revision >= item.revision)) {
      return
    }
    chars += weigh(item) - (known ? weigh(known) : 0)
    items.set(item.itemId, item)
    finder.update(item)
    sorted = null
    seen = null
  }

  function add(page: AgentSessionHistoryPage): void {
    for (const id of page.removedItemIds ?? []) {
      const known = items.get(id)
      if (known) {
        chars -= weigh(known)
      }
      items.delete(id)
      finder.remove(id)
      gone.add(id)
      sorted = null
      seen = null
    }
    for (const item of page.items) {
      if (isRootAgentJournalItem(item)) {
        put(item)
      }
    }
    for (const submission of page.submissions ?? []) {
      const known = submissions.get(submission.clientMessageId)
      if (
        (page.direction !== 'before' || !known) &&
        known?.providerItemId !== submission.providerItemId
      ) {
        seen = null
      }
      if (page.direction !== 'before' || !known) {
        submissions.set(submission.clientMessageId, submission)
      }
    }
    // A long job pushes its turn's own row off the page; the page names it apart.
    if (page.direction !== 'before' && page.latestTurn !== undefined) {
      if (JSON.stringify(latest) !== JSON.stringify(page.latestTurn)) {
        seen = null
      }
      latest = page.latestTurn
      // The turn's own row may be far off this page: what the page says of the turn now is taken over,
      // or its last answer would pass for still being written and never reach the voice.
      const held = latest && items.get(latest.itemId)
      if (latest && held && held.body.kind === 'turn') {
        const body = { kind: 'turn' as const, ...latest.turn }
        if (held.body.state !== body.state) {
          items.set(held.itemId, { ...held, body })
          sorted = seen = null
        }
      }
      if (latest && !items.has(latest.itemId)) {
        put({
          itemId: latest.itemId,
          revision: 0,
          body: { kind: 'turn', ...latest.turn },
          sequence: 0,
          observedAt: latest.observedAt
        } as AgentJournalRenderItem)
      }
    }
  }

  const all = (): AgentJournalRenderItem[] => (sorted ??= [...items.values()].sort(order))

  function build(): VoiceRecordEntry[] {
    const ownKey = ownMessageKeyOf([...submissions.values()])
    const turns = new Map<string, AgentJournalRenderItem>()
    const byTurn = new Map<string, AgentJournalRenderItem[]>()
    const list = all()
    for (const item of list) {
      if (item.body.kind === 'turn') {
        turns.set(item.itemId, item)
      } else if (item.turnScope?.kind === 'turn') {
        const group = byTurn.get(item.turnScope.turnItemId) ?? []
        group.push(item)
        byTurn.set(item.turnScope.turnItemId, group)
      }
    }
    const newest = latest?.itemId ?? list.findLast((item) => item.body.kind === 'turn')?.itemId
    const running = (turnId: string): boolean => {
      const turn = turns.get(turnId)
      return turnId === newest && turn?.body.kind === 'turn' && turn.body.state === 'running'
    }
    const out = new Map<string, { pos: number; entry: VoiceRecordEntry }>()
    const place = (pos: number, entry: VoiceRecordEntry): void => {
      out.set(entry.id, { pos, entry })
    }
    const key = (item: AgentJournalRenderItem): number =>
      item.sequence + (item.sequenceIndex ?? 0) / 1000
    for (const item of list) {
      const { body } = item
      if (body.kind === 'message' && (body.role === 'user' || body.role === 'assistant')) {
        const full = redactVoiceText(messageTextOf(item))
        if (!full) {
          continue
        }
        const scope = item.turnScope?.kind === 'turn' ? item.turnScope.turnItemId : ''
        const last =
          scope && running(scope)
            ? byTurn
                .get(scope)
                ?.findLast(
                  (it) =>
                    it.body.kind !== 'status' &&
                    !(it.body.kind === 'message' && it.body.role === 'reasoning')
                )
            : undefined
        const writing = body.role === 'assistant' && last === item
        const text = writing ? full.slice(0, OPEN_CLIP) : full
        const id = body.role === 'user' ? ownKey(item.itemId) : item.itemId
        place(key(item), {
          id,
          rev: digestOf(text),
          who: body.role === 'assistant' ? 'you' : body.from?.kind === 'agent' ? 'mail' : 'owner',
          text: full,
          at: item.observedAt,
          ...(item.shortened ? { short: true as const } : {}),
          ...(writing ? { open: true as const, text } : {}),
          ...(body.role === 'user' && body.spoken ? { spoken: true as const } : {})
        })
      } else if (
        (body.kind === 'approval' || body.kind === 'question') &&
        body.resolution.state !== 'pending'
      ) {
        const asked = body.kind === 'approval' ? body.title : body.question
        const how =
          body.resolution.state === 'cancelled'
            ? 'not answered'
            : (body.options.find((o) => o.id === body.resolution.selectedOptionId)?.label ??
              'answered')
        const text = redactVoiceText(
          oneLine(
            `${body.kind === 'approval' ? 'Permission asked' : 'You asked'}: ${asked} (${how})`,
            240
          )
        )
        place(key(item), {
          id: item.itemId,
          rev: digestOf(text),
          who: 'note',
          text,
          at: item.observedAt
        })
      }
    }
    for (const [turnId, group] of byTurn) {
      const steps = group.filter(isStep)
      if (steps.length === 0) {
        continue
      }
      const live = running(turnId)
      if (!live) {
        const text = redactVoiceText(workSummary(steps))
        place(key(steps[0]), {
          id: `steps:${turnId}`,
          rev: digestOf(text),
          who: 'steps',
          text,
          at: steps.at(-1)!.observedAt
        })
        continue
      }
      const early = steps.slice(0, -RUNNING_STEPS)
      if (early.length > 0) {
        place(key(early[0]), {
          id: `steps:${turnId}:early`,
          rev: 'early',
          who: 'steps',
          text: `${early.length} earlier steps in this turn`,
          at: early.at(-1)!.observedAt
        })
      }
      for (const step of steps.slice(-RUNNING_STEPS)) {
        const text = redactVoiceText(stepWords(step))
        place(key(step), {
          id: step.itemId,
          rev: digestOf(text),
          who: 'step',
          text,
          at: step.observedAt
        })
      }
    }
    for (const [turnId, turn] of turns) {
      const body = turn.body
      if (
        body.kind !== 'turn' ||
        running(turnId) ||
        body.steered ||
        (body.outcome !== 'failure' &&
          body.outcome !== 'cancellation' &&
          body.state !== 'interrupted')
      ) {
        continue
      }
      const group = byTurn.get(turnId) ?? []
      const failure = group.findLast((item) => item.body.kind === 'status' && item.body.failure)
      const why = failure?.body.kind === 'status' ? `: ${oneLine(failure.body.text, 160)}` : ''
      const text = redactVoiceText(
        body.outcome === 'cancellation' ? 'A turn was stopped.' : `A turn did not finish${why}`
      )
      place((group.at(-1) ? key(group.at(-1)!) : key(turn)) + 0.0005, {
        id: `note:turn:${turnId}`,
        rev: digestOf(text),
        who: 'note',
        text,
        at: body.completedAt ?? turn.observedAt
      })
    }
    return [...out.values()].sort((a, b) => a.pos - b.pos).map((row) => row.entry)
  }

  const view = (unloaded = false): VoiceRecordView => {
    // Nothing read since the last look: the same view, without building it again.
    if (seen?.unloaded !== unloaded) {
      seen = { view: fitToBudget(build(), unloaded), unloaded }
    }
    return seen.view
  }

  const find = (words: string, limit = 5): FoundPiece[] => finder.search(all, words, limit)
  const supply = (item: AgentJournalRenderItem): void => {
    if (!items.has(item.itemId) && !gone.has(item.itemId)) {
      supplied.set(item.itemId, item)
    }
    finder.supply(item, searchTextOf(item, WHOLE_ITEM_CHARS))
  }

  return {
    add,
    view,
    find,
    asked: (since?: number) => askedByOwner(all(), since),
    supply,
    has: (id: string) => items.has(id),
    items: all,
    size: () => chars,
    count: () => items.size
  }
}
