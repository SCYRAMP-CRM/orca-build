// The gate at the top of `startWorker` (step 6 of the plan). For a start made by the Assistant, or by
// an instance in the Assistant's turn, or by a tree worker for its helper: refuse what the hold
// cannot cover, hold back what is over the limit, and give the rest the note and ask mode. A start by
// an instance in the owner's own turn is free of the hold, and is recorded so.
import { randomUUID } from 'node:crypto'
import {
  type StartCaller,
  assistantWorkerNote,
  decideAssistantStart
} from '../../../shared/bots/assistant-start-rules'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { OrchestrationError } from '../../runtime/orchestration/orchestration-error'
import { BOT_ITEM_MAIL_SENDER } from '../../../shared/bots/bot-item-mail-sender'
import { sessionCallerOf } from '../../runtime/orchestration/addressing/orchestration-caller-identity'
import type { OrchestrationEntryCaller } from '../../runtime/orchestration/addressing/orchestration-caller-identity'
import { assistantJobsHeld, readAssistantSettings } from '../bot-assistant-settings'
import { resolveItem } from '../../runtime/rpc/methods/bots-items-write-support'
import { enqueueAssistantStart, markWorkerFree, readAssistantQueue } from './assistant-book'
import {
  activeTreeDispatchIds,
  assistantInUse,
  assistantTreeContext,
  pendingFree
} from './assistant-context'
import { isAssistantTurn } from './assistant-instance-turn'
import { assistantRole } from './assistant-tree'

const ITEM_ORIGIN = 'bot-item:'

type StartLike = {
  spec?: string | undefined
  task?: string | undefined
  taskTitle?: string | undefined
  retryOf?: string | undefined
  agent?: string | undefined
  on?: string | undefined
  terminal?: string | undefined
  origin?: string | undefined
}

export type TreePermission = { agent: string; mode: 'ask' | 'full-access' }

export type AssistantGateResult<P extends StartLike> = {
  params: P
  /** Replaces the permission the start would inherit: a tree worker is always Full access (or
   *  always asks, while the extra check is on). */
  parentPermission?: TreePermission
  /** Set when the start was put in line instead of started. */
  queued?: { queued: true; place: number; item: string | null }
  /** Called with the start's receipt (or undefined when it failed). */
  finished: (receipt: unknown) => void
}

/** Runs a start under the gate: refused, put in line (its answer is the line's), or started with the
 *  tree's note and access mode, and noted free when the owner's own turn made it. */
export async function runWithAssistantGate<P extends StartLike>(
  runtime: OrcaRuntimeService,
  params: P,
  caller: OrchestrationEntryCaller | undefined,
  inTerminal: () => boolean,
  start: (params: P, permission: TreePermission | undefined) => Promise<unknown>,
  /** A start the line itself takes out: it gets the note and mode like any tree start, never waits again. */
  options: { noQueue?: boolean } = {}
): Promise<unknown> {
  const gate = await assistantStartGate(
    runtime,
    params,
    caller,
    inTerminal,
    options.noQueue === true
  )
  if (gate?.queued) {
    // Not a receipt: a start put in line has no Dispatch and no worker-start record to keep, so it is
    // answered as a plain refusal that says where it stands. The line starts it by itself.
    const { place, item } = gate.queued
    throw new OrchestrationError(
      'worker_queued',
      `Queued, not started: place ${place} in the Assistant's line${item ? ` (item ${item})` : ''}. It starts by itself when a worker ends. Do not start it again.`,
      { effectsApplied: false }
    )
  }
  let receipt: unknown
  try {
    receipt = await start(gate?.params ?? params, gate?.parentPermission)
    return receipt
  } finally {
    gate?.finished(receipt)
  }
}

const receiptDispatchId = (receipt: unknown): string | null =>
  typeof receipt === 'object' &&
  receipt !== null &&
  'dispatchId' in receipt &&
  typeof receipt.dispatchId === 'string'
    ? receipt.dispatchId
    : null

function callerKind(role: ReturnType<typeof assistantRole>, session: string): StartCaller {
  if (role === 'assistant') {
    return 'assistant'
  }
  if (role === 'instance') {
    return isAssistantTurn(session) ? 'instance-in-assistant-turn' : 'instance-own-turn'
  }
  return role === 'worker' ? 'worker' : 'other'
}

const titleOf = (params: StartLike): string =>
  (params.taskTitle ?? params.spec ?? 'Queued work').split('\n')[0]!.slice(0, 120)

/** Null when this start is not the tree's. `inTerminal` tells whether Orca would open a terminal. */
export async function assistantStartGate<P extends StartLike>(
  runtime: OrcaRuntimeService,
  params: P,
  caller: OrchestrationEntryCaller | undefined,
  inTerminal: () => boolean,
  noQueue = false
): Promise<AssistantGateResult<P> | null> {
  const session = sessionCallerOf(caller)?.sessionId
  if (!session || !assistantInUse(runtime)) {
    return null
  }
  const tree = assistantTreeContext(runtime)
  const kind = callerKind(assistantRole(tree, session), session)
  if (kind === 'other') {
    return null
  }
  const settings = readAssistantSettings()
  const active =
    kind === 'instance-own-turn'
      ? 0
      : activeTreeDispatchIds(runtime.getOrchestrationDb(), tree).length
  const decision = decideAssistantStart({
    caller: kind,
    on: params.on,
    agent: params.agent,
    terminal: params.terminal,
    inTerminal: kind === 'instance-own-turn' ? false : inTerminal(),
    active,
    maxWorkers: noQueue ? Number.POSITIVE_INFINITY : settings.maxWorkers,
    holdJobs: settings.holdJobs
  })
  switch (decision.act) {
    case 'pass':
      return null
    case 'refuse':
      throw new OrchestrationError('invalid_argument', decision.say, { effectsApplied: false })
    case 'queue': {
      const ref = params.origin?.startsWith(ITEM_ORIGIN)
        ? params.origin.slice(ITEM_ORIGIN.length)
        : null
      // The item may be named by number; the line keeps its uid and number so Undo and the list find it.
      const found = ref ? await itemOf(runtime, ref) : null
      const origin = found?.uid ?? ref
      const same = readAssistantQueue().findIndex(
        (entry) =>
          entry.callerSessionId === session &&
          entry.itemUid === origin &&
          JSON.stringify(entry.params) === JSON.stringify(params)
      )
      if (same !== -1) {
        // The same start asked again keeps its one place in line, never a second one.
        return {
          params,
          queued: { queued: true, place: same + 1, item: origin },
          finished: () => {}
        }
      }
      enqueueAssistantStart({
        id: randomUUID(),
        callerSessionId: session,
        params: { ...params },
        itemUid: origin,
        item: found?.number ?? null,
        title: titleOf(params),
        at: Date.now(),
        tries: 0
      })
      return {
        params,
        queued: {
          queued: true,
          place: readAssistantQueue().length,
          item: found ? String(found.number) : ref
        },
        finished: () => {}
      }
    }
    case 'free': {
      const mine = tree.canonical(session)
      pendingFree.add(mine)
      return {
        params,
        finished: (receipt) => {
          const dispatchId = receiptDispatchId(receipt)
          if (dispatchId) {
            markWorkerFree(dispatchId)
          }
          pendingFree.delete(mine)
        }
      }
    }
    case 'tree':
      return {
        params: {
          ...params,
          agent: params.agent ?? 'claude',
          ...(params.spec !== undefined
            ? { spec: `${params.spec}${assistantWorkerNote(settings.holdJobs)}` }
            : {})
        },
        parentPermission: {
          agent: params.agent ?? 'claude',
          mode: settings.holdJobs ? 'ask' : 'full-access'
        },
        // A start by task or retry has no spec of ours to add the note to: it goes as mail instead.
        finished: (receipt) => {
          const dispatchId = receiptDispatchId(receipt)
          if (params.spec === undefined && dispatchId) {
            sendWorkerNoteMail(runtime, dispatchId)
          }
        }
      }
  }
}

/** The note every tree worker gets, as mail to the new worker, for a start that had no spec to carry it. */
export function sendWorkerNoteMail(
  runtime: Pick<OrcaRuntimeService, 'getOrchestrationDb' | 'notifyMessageArrived'>,
  dispatchId: string
): void {
  try {
    const to = `dispatch:${dispatchId}`
    runtime.getOrchestrationDb().insertMessage({
      id: `msg_assistant_note_${dispatchId}`,
      from: BOT_ITEM_MAIL_SENDER,
      to,
      type: 'status',
      subject: 'How to report',
      body: assistantWorkerNote(assistantJobsHeld())
        .replace(/^\s*---\s*/, '')
        .trim(),
      orcaAuthored: 'item-mail'
    })
    runtime.notifyMessageArrived(to, 'status')
  } catch (error) {
    console.warn('[assistant] could not send the progress note to a worker', error)
  }
}

async function itemOf(
  runtime: OrcaRuntimeService,
  ref: string
): Promise<{ uid: string; number: number } | null> {
  try {
    const record = await resolveItem(runtime.botItems.store(), ref)
    return { uid: record.uid, number: record.number }
  } catch {
    return null
  }
}
