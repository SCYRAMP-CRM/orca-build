// Builds the tree's reader and context from Orca's own records. Nothing here keeps state.
import type { Bot } from '../../../shared/bot-types'
import { createChatOrcaSessionIdResolver } from '../../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id'
import type { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import { assistantInUse } from './assistant-in-use'
import { type AssistantBook, loadAssistantBook, readAssistantBook } from './assistant-book'
import {
  type AssistantRole,
  type AssistantTreeContext,
  type TreeDispatch,
  type TreeReader,
  assistantRole,
  isTreeDispatch
} from './assistant-tree'

const COLUMNS = 'id, creator_dispatch_id, creator_orca_session_id'

/** A worker chat is named here the moment it is made, before its Dispatch row names it, so its first
 *  launch already knows it is a tree worker and gets the hold (trap 5 of step 4). */
const earlyWorkerDispatch = new Map<string, string>()
const EARLY_KEEP = 2000

export function registerWorkerSessionDispatch(sessionId: string, dispatchId: string): void {
  earlyWorkerDispatch.set(sessionId, dispatchId)
  if (earlyWorkerDispatch.size > EARLY_KEEP) {
    const oldest = earlyWorkerDispatch.keys().next().value
    if (oldest !== undefined) {
      earlyWorkerDispatch.delete(oldest)
    }
  }
}

export function treeReaderOf(db: OrchestrationDb): TreeReader {
  const byId = db.db.prepare(`SELECT ${COLUMNS} FROM dispatch_contexts WHERE id = ?`)
  const bySession = db.db.prepare(
    `SELECT ${COLUMNS} FROM dispatch_contexts WHERE assignee_orca_session_id = ? ORDER BY rowid DESC LIMIT 1`
  )
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the statements select exactly the TreeDispatch columns.
  const row = (value: unknown) => value as TreeDispatch | undefined
  return {
    dispatchById: (id) => row(byId.get(id)),
    dispatchOfSession: (sessionId) => {
      const early = earlyWorkerDispatch.get(sessionId)
      return (early ? row(byId.get(early)) : undefined) ?? row(bySession.get(sessionId))
    }
  }
}

type RuntimeForTree = {
  bots: { list(): readonly Pick<Bot, 'assistantChat'>[] }
  getOrchestrationDb(): OrchestrationDb
}

/** The tree as it stands now: the book, the Assistant chat of the owner's bots, /clear lineage. */
export { assistantInUse }

export function assistantTreeContext(runtime: RuntimeForTree): AssistantTreeContext {
  return treeContextOf(runtime, readAssistantBook())
}

/** The same tree, with the book read without blocking. Throws where the book cannot be read. */
export async function loadAssistantTreeContext(
  runtime: RuntimeForTree
): Promise<AssistantTreeContext> {
  return treeContextOf(runtime, await loadAssistantBook())
}

function treeContextOf(runtime: RuntimeForTree, book: AssistantBook): AssistantTreeContext {
  const place = runtime.bots.list().find((bot) => bot.assistantChat)?.assistantChat
  return {
    reader: treeReaderOf(runtime.getOrchestrationDb()),
    book,
    assistantSessionId: place?.sessionId ?? null,
    canonical: createChatOrcaSessionIdResolver(),
    pendingFree
  }
}

/** Instances in the middle of starting a worker from the owner's own turn (step 6). */
export const pendingFree = new Set<string>()

/** The Dispatches of the tree that are pending or running now, helpers included. */
export function activeTreeDispatchIds(db: OrchestrationDb, tree: AssistantTreeContext): string[] {
  const rows = db.db
    .prepare(`SELECT ${COLUMNS} FROM dispatch_contexts WHERE status IN ('pending', 'dispatched')`)
    .all()
  return rows.flatMap(({ id }) => (typeof id === 'string' && isTreeDispatch(tree, id) ? [id] : []))
}

export function assistantRoleOf(runtime: RuntimeForTree, sessionId: string): AssistantRole | null {
  return assistantRole(assistantTreeContext(runtime), sessionId)
}
