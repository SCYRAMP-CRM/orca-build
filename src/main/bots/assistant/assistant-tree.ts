// Who is in the Assistant's tree: the Assistant, its instances, and every worker started below them.
// The role of a chat decides what is held (step 3) and whose turn it is. Pure over a small reader,
// so tests need no database.
import type { AssistantBook } from './assistant-book'

export type AssistantRole = 'assistant' | 'instance' | 'worker'

/** The part of a Dispatch row the walk reads. */
export type TreeDispatch = {
  id: string
  creator_dispatch_id: string | null
  creator_orca_session_id: string | null
}

export type TreeReader = {
  dispatchById(id: string): TreeDispatch | undefined
  /** The newest Dispatch given to this chat (settled or not). */
  dispatchOfSession(sessionId: string): TreeDispatch | undefined
}

export const MAX_TREE_STEPS = 20

/** The top Dispatch of a chain of `creator_dispatch_id` links, and the chat that started it. A chain
 *  that is cut (a missing row) or longer than 20 steps has no root. `chain` lists the Dispatches walked,
 *  the first being the one asked about. */
export function rootOf(
  reader: TreeReader,
  dispatchId: string
): { id: string; creatorSessionId: string | null; chain: string[]; broken: boolean } | null {
  const chain: string[] = []
  let current = reader.dispatchById(dispatchId)
  while (current && chain.length < MAX_TREE_STEPS) {
    if (chain.includes(current.id)) {
      return null
    }
    chain.push(current.id)
    if (current.creator_dispatch_id === null) {
      return {
        id: current.id,
        creatorSessionId: current.creator_orca_session_id,
        chain,
        broken: false
      }
    }
    const parent = reader.dispatchById(current.creator_dispatch_id)
    if (!parent) {
      // The row above is gone: only its starter's own session can still be told.
      return {
        id: current.id,
        creatorSessionId: current.creator_orca_session_id,
        chain,
        broken: true
      }
    }
    current = parent
  }
  return null
}

export type AssistantTreeContext = {
  reader: TreeReader
  book: Pick<AssistantBook, 'instances' | 'free'> & Partial<Pick<AssistantBook, 'jobs'>>
  /** The Assistant chat's session id, if there is one. */
  assistantSessionId: string | null
  /** Maps a session to the root of its /clear lineage, so a cleared chat is still itself. */
  canonical: (sessionId: string) => string
  /** Instances that are starting a worker in the owner's own turn: that worker is free of the hold,
   *  and must be known so before its first launch. */
  pendingFree?: ReadonlySet<string>
}

export function isInstanceSession(
  context: Pick<AssistantTreeContext, 'book' | 'canonical'>,
  sessionId: string
): boolean {
  const canonical = context.canonical(sessionId)
  return context.book.instances.some((entry) => context.canonical(entry.sessionId) === canonical)
}

export function isAssistantChatSession(
  context: Pick<AssistantTreeContext, 'assistantSessionId' | 'canonical'>,
  sessionId: string
): boolean {
  return (
    context.assistantSessionId !== null &&
    context.canonical(context.assistantSessionId) === context.canonical(sessionId)
  )
}

/** What a chat is in the tree, or null when it is not in it. A worker is a chat whose Dispatch has the
 *  Assistant or an instance at the top, and that is not free of the hold. */
export function assistantRole(
  context: AssistantTreeContext,
  sessionId: string
): AssistantRole | null {
  if (isAssistantChatSession(context, sessionId)) {
    return 'assistant'
  }
  if (isInstanceSession(context, sessionId)) {
    return 'instance'
  }
  const dispatch = context.reader.dispatchOfSession(sessionId)
  return dispatch && isTreeDispatch(context, dispatch.id) ? 'worker' : null
}

/** Whether the Assistant started this chat: a job of its tree, or an instance it made itself. A Home
 *  chat it only passes work to is not one. */
export function isAssistantSpawned(context: AssistantTreeContext, sessionId: string): boolean {
  const role = assistantRole(context, sessionId)
  if (role !== 'instance') {
    return role === 'worker'
  }
  const canonical = context.canonical(sessionId)
  return context.book.instances.some(
    (entry) => entry.madeByAssistant && context.canonical(entry.sessionId) === canonical
  )
}

/** Whether a Dispatch belongs to the tree: the Assistant or an instance at the top of its chain, and
 *  no free worker on the way. */
export function isTreeDispatch(context: AssistantTreeContext, dispatchId: string): boolean {
  const root = rootOf(context.reader, dispatchId)
  if (!root?.creatorSessionId) {
    return false
  }
  const starter = root.creatorSessionId
  const treeStarter =
    isAssistantChatSession(context, starter) || isInstanceSession(context, starter)
  if (!treeStarter) {
    return false
  }
  if (context.pendingFree?.has(context.canonical(starter))) {
    return false
  }
  // A cut chain is trusted only for a direct child of the Assistant or an instance.
  if (root.broken && root.chain.length > 1) {
    return false
  }
  const free = new Set(context.book.free.map((entry) => entry.dispatchId))
  return !root.chain.some((id) => free.has(id))
}
