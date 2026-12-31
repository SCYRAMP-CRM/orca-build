// The access mode of the chats the Assistant starts. A record of the ones whose mode someone chose (a
// person by hand, or the owner asking the Assistant), and the one-time move of older jobs, saved as Ask,
// to Full access. Kept in `assistant-job-permissions.json`, which an older Orca ignores.
import { promises as fsp } from 'node:fs'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { AgentSessionRecordStore } from '../../runtime/agent-session/records/agent-session-record-store'
import { createChatOrcaSessionIdResolver } from '../../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id'
import type { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import type { Bot } from '../../../shared/bot-types'
import { loadAssistantSettings } from '../bot-assistant-settings'
import { loadAssistantBook } from './assistant-book'
import { pendingFree, treeReaderOf } from './assistant-context'
import { isAssistantSpawned } from './assistant-tree'

const FILE = 'assistant-job-permissions.json'
const KEEP_CHOSEN = 2000
/** Modes a job may still hold from before: a mode someone had to pick (auto, accept-edits) stays. */
const MOVED_FROM: readonly (string | undefined)[] = ['ask', 'own', undefined]

export type ChosenBy = 'person' | 'owner-through-assistant'
type Changed = { sessionId: string; old: string | null; at: string }
type Held = { moved: boolean; changed: Changed[]; chosen: Record<string, ChosenBy> }

type RuntimeForJobs = {
  bots: { list(): readonly Pick<Bot, 'assistantChat'>[] }
  getOrchestrationDb(): OrchestrationDb
}

/** One read or write at a time, so a pick made during the move is never lost. */
let queue: Promise<unknown> = Promise.resolve()
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work)
  queue = next.catch(() => {})
  return next
}

const file = (): string => join(getAppEnvironment().getPath('userData'), FILE)

async function readHeld(): Promise<Held> {
  let text: string
  try {
    text = await fsp.readFile(file(), 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return { moved: false, changed: [], chosen: {} }
    }
    throw error
  }
  // An unreadable file throws: moving without knowing what was chosen could undo someone's pick.
  const value: Partial<Held> = JSON.parse(text)
  return {
    moved: value.moved === true,
    changed: Array.isArray(value.changed) ? value.changed : [],
    chosen: { ...value.chosen }
  }
}

async function writeHeld(held: Held): Promise<void> {
  const target = file()
  const temporary = `${target}.${process.pid}.tmp`
  await fsp.mkdir(join(target, '..'), { recursive: true })
  await fsp.writeFile(temporary, `${JSON.stringify(held)}\n`, 'utf8')
  await fsp.rename(temporary, target)
}

/** Writes a chat's saved mode, as the next start of its agent reads it. False when there is no chat. */
export async function setChatPermissionMode(
  store: Pick<AgentSessionRecordStore, 'getRecord' | 'replaceSessionOptions'>,
  sessionId: string,
  permissionMode: string
): Promise<boolean> {
  const record = store.getRecord(sessionId)
  if (!record) {
    return false
  }
  await store.replaceSessionOptions({
    sessionId,
    fence: record.lease.runtimeFence,
    permissionMode,
    now: Date.now()
  })
  return true
}

const assistantChatOf = (runtime: RuntimeForJobs): string | null =>
  runtime.bots.list().find((bot) => bot.assistantChat)?.assistantChat?.sessionId ?? null

/** Someone chose this chat's mode, so Orca's own rule leaves it alone from here on. A choice made
 *  through the Assistant never counts for the Assistant chat itself. */
export async function noteChosenAccess(
  runtime: RuntimeForJobs,
  sessionId: string,
  by: ChosenBy
): Promise<void> {
  try {
    const assistant = assistantChatOf(runtime)
    if (!assistant) {
      return
    }
    const canonical = createChatOrcaSessionIdResolver()
    if (by === 'owner-through-assistant' && canonical(sessionId) === canonical(assistant)) {
      return
    }
    await inTurn(async () => {
      const held = await readHeld()
      delete held.chosen[sessionId]
      held.chosen[sessionId] = by
      for (const old of Object.keys(held.chosen).slice(0, -KEEP_CHOSEN)) {
        delete held.chosen[old]
      }
      await writeHeld(held)
    })
  } catch (error) {
    console.warn('[assistant] could not remember a chosen access mode', error)
  }
}

type JobStore = Pick<
  AgentSessionRecordStore,
  | 'readOnly'
  | 'listRecords'
  | 'lineageRevision'
  | 'listConversations'
  | 'deletedChats'
  | 'isSessionUnreadable'
  | 'replaceSavedPermissionModes'
>

/** Once, at the first start after the update: the chats the Assistant started that still ask are put
 *  on Full access. Run by the chat host's install before the host exists, so nothing can start or
 *  resume on the old mode. Each chat is written down with its old value before anything is changed, so
 *  a run cut short is finished by the next start, and a chosen mode is never touched. */
export async function moveAssistantJobsToFullAccess(
  runtime: RuntimeForJobs,
  store: JobStore
): Promise<void> {
  try {
    if (store.readOnly || (await loadAssistantSettings()).holdJobs) {
      return
    }
    await inTurn(async () => {
      const held = await readHeld()
      if (held.moved) {
        return
      }
      const assistant = assistantChatOf(runtime)
      const book = await loadAssistantBook()
      // An Orca that never had an Assistant is left as it is.
      if (!assistant && book.instances.length === 0) {
        return
      }
      const tree = {
        reader: treeReaderOf(runtime.getOrchestrationDb()),
        book,
        assistantSessionId: assistant,
        canonical: createChatOrcaSessionIdResolver({
          listRecords: store.listConversations,
          lineageRevision: store.lineageRevision
        }),
        pendingFree
      }
      const move = new Map<string, string>()
      for (const { sessionId, permissionMode } of store.listRecords()) {
        if (
          !MOVED_FROM.includes(permissionMode) ||
          Object.hasOwn(held.chosen, sessionId) ||
          store.deletedChats.hasSession(sessionId) ||
          store.isSessionUnreadable(sessionId) ||
          // A cleared chat is still the job it was.
          !isAssistantSpawned(tree, tree.canonical(sessionId))
        ) {
          continue
        }
        move.set(sessionId, 'full-access')
        if (!held.changed.some((entry) => entry.sessionId === sessionId)) {
          held.changed.push({
            sessionId,
            old: permissionMode ?? null,
            at: new Date().toISOString()
          })
        }
      }
      await writeHeld(held)
      if (move.size > 0) {
        await store.replaceSavedPermissionModes(move)
      }
      held.moved = true
      await writeHeld(held)
    })
  } catch (error) {
    console.warn('[assistant] could not move the older jobs to Full access', error)
  }
}
