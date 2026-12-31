// Whether the Assistant's jobs may work without asking: the owner's own Full access choice on the
// Assistant chat, checked for every call. Full access that a chat merely started with does not
// count, so nobody gets it without picking it.
// The pick and the job folders are read once from disk, then held; nothing here blocks the thread.
import { promises as fsp } from 'node:fs'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { Bot } from '../../../shared/bot-types'
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'

type RuntimeForChoice = { bots: { list(): readonly Pick<Bot, 'assistantChat'>[] } }

const PICK_FILE = 'assistant-full-access.json'
const FOLDERS_FILE = 'assistant-job-folders.json'
const KEEP_JOBS = 200
const KEEP_FOLDERS = 500

type Held = { pickedFor: string | null; folders: Map<string, string[]> }

const loads = new Map<string, Promise<Held>>()
const ready = new Map<string, Held>()
let writing: Promise<void> = Promise.resolve()

const userData = (): string => getAppEnvironment().getPath('userData')

async function readJson(file: string): Promise<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(await fsp.readFile(file, 'utf8'))
    return typeof value === 'object' && value !== null ? { ...value } : {}
  } catch {
    // Absent or unreadable means nothing was picked: the jobs ask.
    return {}
  }
}

async function readHeld(directory: string): Promise<Held> {
  const [pick, jobs] = await Promise.all([
    readJson(join(directory, PICK_FILE)),
    readJson(join(directory, FOLDERS_FILE))
  ])
  const folders = new Map<string, string[]>()
  for (const [job, list] of Object.entries(jobs)) {
    if (Array.isArray(list)) {
      folders.set(
        job,
        list.filter((entry) => typeof entry === 'string')
      )
    }
  }
  const pickedFor = typeof pick.fullAccessPickedFor === 'string' ? pick.fullAccessPickedFor : null
  const held = { pickedFor, folders }
  ready.set(directory, held)
  return held
}

function load(directory: string): Promise<Held> {
  let loading = loads.get(directory)
  if (!loading) {
    loading = readHeld(directory)
    loads.set(directory, loading)
  }
  return loading
}

/** Reads what was picked before this start. Awaited before a chat is held, so the checks below
 *  can answer from memory. */
export async function loadAssistantFullAccess(): Promise<void> {
  try {
    await load(userData())
  } catch {
    // Not read: the jobs ask.
  }
}

/** Forgets what is held, as a restart does (tests). */
export function forgetAssistantFullAccess(): void {
  loads.clear()
  ready.clear()
}

/** One write at a time, each through a temporary file. A failed one only means asking again. */
function write(directory: string, name: string, value: unknown): Promise<void> {
  const file = join(directory, name)
  const temporary = `${file}.${process.pid}.tmp`
  writing = writing.then(async () => {
    try {
      await fsp.mkdir(directory, { recursive: true })
      await fsp.writeFile(temporary, `${JSON.stringify(value)}\n`, 'utf8')
      await fsp.rename(temporary, file)
    } catch {
      // Not remembered after a restart.
    }
  })
  return writing
}

const assistantChatId = (runtime: RuntimeForChoice): string | null =>
  runtime.bots.list().find((bot) => bot.assistantChat)?.assistantChat?.sessionId ?? null

/** A person picked a permission in some chat; only the Assistant chat's pick is remembered. */
export async function noteAssistantPermissionPick(
  runtime: RuntimeForChoice,
  sessionId: string,
  mode: string
): Promise<void> {
  if (assistantChatId(runtime) !== sessionId) {
    return
  }
  const directory = userData()
  const held = await load(directory)
  held.pickedFor = mode === 'full-access' ? sessionId : null
  await write(directory, PICK_FILE, { fullAccessPickedFor: held.pickedFor })
}

export function assistantFullAccess(runtime: RuntimeForChoice): boolean {
  try {
    const sessionId = assistantChatId(runtime)
    if (!sessionId || ready.get(userData())?.pickedFor !== sessionId) {
      return false
    }
    const record = getStructuredAgentSessionHost()?.deps.store.getRecord(sessionId)
    return record?.permissionMode === 'full-access'
  } catch {
    return false
  }
}

export function readJobFolders(dispatchId: string): string[] {
  try {
    return [...(ready.get(userData())?.folders.get(dispatchId) ?? [])]
  } catch {
    return []
  }
}

export async function addJobFolders(dispatchId: string, folders: readonly string[]): Promise<void> {
  if (folders.length === 0) {
    return
  }
  const directory = userData()
  const held = await load(directory)
  const next = [...new Set([...(held.folders.get(dispatchId) ?? []), ...folders])]
  // Re-inserted so the jobs dropped first are the ones quiet longest.
  held.folders.delete(dispatchId)
  held.folders.set(dispatchId, next.slice(-KEEP_FOLDERS))
  for (const job of [...held.folders.keys()].slice(0, -KEEP_JOBS)) {
    held.folders.delete(job)
  }
  await write(directory, FOLDERS_FILE, Object.fromEntries(held.folders))
}
