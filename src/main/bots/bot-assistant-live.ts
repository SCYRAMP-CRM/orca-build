// The Assistant's live list, built from Orca's own records: the owner's open items with the workers
// linked to them, and workers that have no item. `buildAssistantLive` is pure; `readAssistantLive`
// does the reads. Neither calls a model or a worker.
import {
  type AssistantLive,
  type AssistantLiveRow,
  assistantWorkerState,
  sortAssistantRows
} from '../../shared/bots/bot-assistant-live'
import { type BotItem, isLiveBotItemWorker } from '../../shared/bots/bot-items'
import type { BotWorkerSummary } from '../../shared/bots/bot-work-list'
import { cleanBotWorkText } from './bot-work-turn-note'
import type { AssistantHoldRecord } from './assistant/assistant-holds'

export type AssignedInstance = {
  name: string
  gone: boolean
  assignedAt?: number
  running?: boolean
  pending?: boolean
}

type Dispatch = Extract<BotItem['links'][number], { kind: 'dispatch' }>
export type AssistantWorker = BotWorkerSummary & { botId: string; botName: string }

export type AssistantQueuedStart = {
  id: string
  title: string
  item: number | null
  itemUid: string | null
  at: number
}

const text = (value: string | null | undefined, max = 90): string | null => {
  const clean = cleanBotWorkText(value ?? '').trim()
  return clean ? (clean.length > max ? `${clean.slice(0, max - 1)}…` : clean) : null
}
const short = (id: string): string => id.replace(/^(dispatch|ctx)[:_-]?/i, '').slice(0, 6)
const prOf = (pr: object | null | undefined): { number: number; url: string | null } | null => {
  if (!pr || !('number' in pr) || typeof pr.number !== 'number') {
    return null
  }
  return { number: pr.number, url: 'url' in pr && typeof pr.url === 'string' ? pr.url : null }
}

export function buildAssistantLive(input: {
  items: readonly BotItem[]
  workers: readonly AssistantWorker[]
  /** The bot this list is for; other bots' work shows with their name. */
  botId: string
  /** The Assistant's own chat id: work it started can be undone. */
  assistantChatId: string | null
  queued: readonly AssistantQueuedStart[]
  /** Open questions of the tree's workers, waiting for the owner. */
  holds?: readonly AssistantHoldRecord[]
  /** When each worker's agent last did anything (its Dispatch's heartbeat), by Dispatch id. */
  activity?: ReadonlyMap<string, number>
  running: number
  maxWorkers: number
  now: number
  chats?: AssistantLive['chats']
  others?: number
  /** Item uid -> the name of the instance that has the job. */
  instanceOfItem?: ReadonlyMap<string, AssignedInstance>
}): AssistantLive {
  const { now } = input
  // A worker that waits for the owner's yes is not stuck.
  const waitsForYes = new Set((input.holds ?? []).map((hold) => hold.dispatchId))
  const rows: AssistantLiveRow[] = []
  const claimed = new Set<string>()
  const byDispatch = new Map(input.workers.map((worker) => [worker.dispatchId, worker]))
  for (const item of input.items) {
    const dispatches = item.links.filter((link): link is Dispatch => link.kind === 'dispatch')
    const latest = dispatches.toSorted((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0]
    const worker = latest
      ? (byDispatch.get(latest.latest ?? latest.ref) ?? byDispatch.get(latest.ref))
      : undefined
    for (const link of dispatches) {
      claimed.add(link.ref)
      if (link.latest) {
        claimed.add(link.latest)
      }
    }
    const instance = input.instanceOfItem?.get(item.uid)
    const base = {
      id: `item:${item.uid}`,
      title: text(item.title) ?? `Item ${item.number}`,
      bot: item.owner.botId === input.botId ? null : (item.owner.name ?? null),
      chat: text(item.chat.title, 40),
      item: item.number,
      itemUid: item.uid,
      itemBotId: item.owner.botId,
      startedAt: latest?.startedAt ?? item.createdAt,
      dispatchId: latest ? (latest.latest ?? latest.ref) : null,
      pr: prOf(latest?.pr ?? worker?.pr),
      ask: null,
      canUndo: false,
      hold: null,
      instance: instanceLabel(instance)
    }
    const who = latest
      ? `${latest.agent ?? worker?.agent ?? 'worker'} · ${short(latest.ref)}`
      : null
    if (item.status === 'needs_you') {
      const decision = item.question?.decisions?.[0]
      rows.push({
        ...base,
        state: 'needs_you',
        who,
        step: text(decision?.question ?? item.question?.gist ?? 'Waiting for your answer', 140),
        stepAt: item.lastActivityAt,
        ask: decision
          ? { question: decision.question, options: decision.replies.map((reply) => reply.label) }
          : null
      })
    } else if (item.status === 'waiting') {
      rows.push({
        ...base,
        state: 'waiting',
        who,
        step: text(item.wait?.text ?? 'Waiting'),
        stepAt: item.wait?.at ?? item.lastActivityAt
      })
    } else if (item.status === 'working') {
      if (latest && isLiveBotItemWorker(latest.state)) {
        const signalAt = Math.max(
          worker?.progressUpdatedAt ?? 0,
          latest.startedAt ?? 0,
          item.lastActivityAt,
          input.activity?.get(latest.latest ?? latest.ref) ?? 0
        )
        const unreadable = latest.state === 'unknown'
        rows.push({
          ...base,
          state: unreadable
            ? 'out_of_contact'
            : waitsForYes.has(latest.latest ?? latest.ref)
              ? 'working'
              : assistantWorkerState(signalAt, now),
          who,
          step:
            text(worker?.progressNote) ??
            (unreadable ? "Orca can't read this worker now" : 'Started'),
          stepAt: worker?.progressNote
            ? (worker.progressUpdatedAt ?? null)
            : (latest.startedAt ?? null),
          canUndo:
            !unreadable && input.assistantChatId !== null && item.chat.id === input.assistantChatId
        })
      } else if (latest?.state === 'completed') {
        rows.push({
          ...base,
          state: 'ready',
          who,
          step: text(latest.report?.subject ?? 'The worker finished'),
          stepAt: latest.settledAt ?? item.lastActivityAt
        })
      } else if (latest) {
        rows.push({
          ...base,
          state: 'stopped',
          who,
          step: text(
            latest.reason ?? `The worker ${latest.state === 'failed' ? 'failed' : 'stopped'}`
          ),
          stepAt: latest.settledAt ?? item.lastActivityAt
        })
      } else if (
        instance &&
        !instance.gone &&
        (instance.pending ||
          instance.running ||
          assistantWorkerState(
            Math.max(instance.assignedAt ?? 0, item.lastActivityAt ?? 0),
            now
          ) === 'working')
      ) {
        rows.push({
          ...base,
          state: instance.pending ? 'waiting' : 'working',
          who: instance.name,
          step: instance.pending ? 'Waiting for handoff delivery' : `Assigned to ${instance.name}`,
          stepAt: Math.max(instance.assignedAt ?? 0, item.lastActivityAt ?? 0)
        })
      } else {
        rows.push({
          ...base,
          state: 'stuck',
          who: null,
          step: instance?.gone
            ? 'Its Home was deleted. Give the work to another instance, or undo it.'
            : 'In progress, but nothing is running for it',
          stepAt: item.lastActivityAt
        })
      }
    }
  }
  for (const worker of input.workers) {
    if (claimed.has(worker.dispatchId)) {
      continue
    }
    const live =
      worker.state === null || worker.state === 'working' || worker.state === 'unverifiable'
    const readyPr =
      worker.state === 'completed' &&
      worker.pr !== null &&
      ['open', 'draft'].includes(worker.pr.state)
    if (!live && !readyPr) {
      continue
    }
    const signalAt = Math.max(
      worker.progressUpdatedAt ?? 0,
      worker.startedAt ?? 0,
      input.activity?.get(worker.dispatchId) ?? 0
    )
    rows.push({
      id: `dispatch:${worker.dispatchId}`,
      title: text(worker.title) ?? 'Worker',
      state: readyPr
        ? 'ready'
        : worker.state === 'working'
          ? waitsForYes.has(worker.dispatchId)
            ? 'working'
            : assistantWorkerState(signalAt || null, now)
          : 'out_of_contact',
      who: `${worker.agent ?? 'worker'} · ${short(worker.dispatchId)}`,
      bot: worker.botId === input.botId ? null : worker.botName,
      chat: text(worker.source.title, 40),
      step: text(worker.progressNote) ?? (readyPr ? `PR #${worker.pr?.number} is open` : 'Started'),
      stepAt: worker.progressNote ? (worker.progressUpdatedAt ?? null) : (worker.startedAt ?? null),
      startedAt: worker.startedAt,
      item: null,
      itemUid: null,
      itemBotId: null,
      dispatchId: worker.dispatchId,
      pr: prOf(worker.pr),
      ask: null,
      canUndo: false,
      hold: null
    })
  }
  for (const hold of input.holds ?? []) {
    rows.push({
      id: `hold:${hold.approvalId}`,
      title: `Hold ${hold.number}: ${hold.say}`,
      state: 'needs_you',
      who: null,
      bot: null,
      chat: null,
      step: text(hold.command, 140) ?? hold.say,
      stepAt: hold.at,
      startedAt: hold.at,
      item: null,
      itemUid: null,
      itemBotId: null,
      dispatchId: hold.dispatchId,
      pr: null,
      ask: null,
      canUndo: false,
      hold: {
        number: hold.number,
        say: hold.say,
        command: hold.command,
        dispatchId: hold.dispatchId,
        approvalId: hold.approvalId
      }
    })
  }
  for (const queued of input.queued) {
    rows.push({
      id: `queued:${queued.id}`,
      title: text(queued.title) ?? 'Queued work',
      state: 'queued',
      who: null,
      bot: null,
      chat: 'Assistant',
      step: `Starts when one of the ${input.maxWorkers} running workers ends`,
      stepAt: queued.at,
      startedAt: queued.at,
      item: queued.item,
      itemUid: queued.itemUid,
      itemBotId: input.botId,
      dispatchId: null,
      pr: null,
      ask: null,
      canUndo: true,
      hold: null
    })
  }
  return {
    rows: sortAssistantRows(rows),
    running: input.running,
    maxWorkers: input.maxWorkers,
    queued: input.queued.length,
    chats: input.chats ?? [],
    others: input.others ?? 0,
    at: now
  }
}

const instanceLabel = (instance: { name: string; gone: boolean } | undefined): string | null =>
  instance ? (instance.gone ? `${instance.name} (deleted)` : instance.name) : null
