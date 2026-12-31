// The Assistant's own facts in one small file beside the profile, `assistant-book.json`: its
// instances, the jobs given to them, the waiting line, workers that are free of the hold, alerts
// already sent and owner answers already used. Nothing else of Orca's databases is touched, so an
// older Orca still opens them and switching the Assistant off leaves everything else as it was.
// Reads never throw: a file that cannot be read is kept aside under another name and the book starts
// empty.
import { promises as fsp, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'

export type AssistantInstance = {
  sessionId: string
  name: string
  subject: string
  madeByAssistant: boolean
  createdAt: number
}
export type AssistantJob = {
  itemUid: string
  instanceSessionId: string
  at: number
  nudges: number
  pendingDelivery?: string
}
export type AssistantQueueEntry = {
  id: string
  callerSessionId: string
  /** The start the caller asked for, as `orchestration.workerStart` takes it. */
  params: Record<string, unknown>
  itemUid: string | null
  /** The item's number, for the list. */
  item: number | null
  title: string
  at: number
  tries: number
}
export type AssistantBook = {
  v: 1
  instances: AssistantInstance[]
  jobs: AssistantJob[]
  queue: AssistantQueueEntry[]
  free: { dispatchId: string; at: number }[]
  alerted: { key: string; at: number }[]
  usedYes: { messageId: string; at: number }[]
  /** Hold numbers: small, counted per day, and the time Orca first saw the question. */
  holds: { approvalId: string; n: number; day: string; at: number }[]
  /** When alerts were armed (the switch turned on and what was present marked as told); null: not yet. */
  armedAt: number | null
}

export const ASSISTANT_BOOK_FILE = 'assistant-book.json'
export const ALERTED_KEEP = 500
export const USED_YES_KEEP = 200
export const HOLDS_KEEP = 300

export function emptyAssistantBook(): AssistantBook {
  return {
    v: 1,
    instances: [],
    jobs: [],
    queue: [],
    free: [],
    alerted: [],
    usedYes: [],
    holds: [],
    armedAt: null
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(isRecord) : []
const str = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null
const num = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

/** Reads each entry for what it must hold, drops the rest. */
export function parseAssistantBook(raw: unknown): AssistantBook | null {
  if (!isRecord(raw) || raw.v !== 1) {
    return null
  }
  const book = emptyAssistantBook()
  for (const entry of list(raw.instances)) {
    const sessionId = str(entry.sessionId)
    if (sessionId) {
      book.instances.push({
        sessionId,
        name: str(entry.name) ?? 'Home',
        subject: str(entry.subject) ?? '',
        madeByAssistant: entry.madeByAssistant === true,
        createdAt: num(entry.createdAt)
      })
    }
  }
  for (const entry of list(raw.jobs)) {
    const itemUid = str(entry.itemUid)
    const instanceSessionId = str(entry.instanceSessionId)
    if (itemUid && instanceSessionId) {
      const pendingDelivery = str(entry.pendingDelivery)
      book.jobs.push({
        itemUid,
        instanceSessionId,
        at: num(entry.at),
        nudges: num(entry.nudges),
        ...(pendingDelivery ? { pendingDelivery } : {})
      })
    }
  }
  for (const entry of list(raw.queue)) {
    const id = str(entry.id)
    const callerSessionId = str(entry.callerSessionId)
    if (id && callerSessionId && isRecord(entry.params)) {
      book.queue.push({
        id,
        callerSessionId,
        params: entry.params,
        itemUid: str(entry.itemUid),
        item: typeof entry.item === 'number' ? entry.item : null,
        title: str(entry.title) ?? 'Queued work',
        at: num(entry.at),
        tries: num(entry.tries)
      })
    }
  }
  for (const entry of list(raw.free)) {
    const dispatchId = str(entry.dispatchId)
    if (dispatchId) {
      book.free.push({ dispatchId, at: num(entry.at) })
    }
  }
  for (const entry of list(raw.alerted)) {
    const key = str(entry.key)
    if (key) {
      book.alerted.push({ key, at: num(entry.at) })
    }
  }
  for (const entry of list(raw.usedYes)) {
    const messageId = str(entry.messageId)
    if (messageId) {
      book.usedYes.push({ messageId, at: num(entry.at) })
    }
  }
  book.armedAt = typeof raw.armedAt === 'number' ? raw.armedAt : null
  for (const entry of list(raw.holds)) {
    const approvalId = str(entry.approvalId)
    const n = num(entry.n, -1)
    if (approvalId && n >= 0) {
      book.holds.push({ approvalId, n, day: str(entry.day) ?? '', at: num(entry.at) })
    }
  }
  return book
}

const bookFile = (): string => join(getAppEnvironment().getPath('userData'), ASSISTANT_BOOK_FILE)

function keepAside(file: string, why: string): void {
  try {
    renameSync(file, `${file}.unreadable-${Date.now()}`)
  } catch {
    // Nothing more can be done; the book starts empty either way.
  }
  console.warn(`[assistant] assistant-book.json could not be read (${why}); started a new one`)
}

/** The book as this process last read or wrote it. Orca is the only writer, so it is read from the file
 *  once, at first use, and after that every read is a copy of this: a read on every call, turn or list
 *  refresh never touches the disk. */
let held: { file: string; book: AssistantBook } | null = null

/** Forgets the held book, so the next read goes to the file (a test that edits the file itself). */
export function forgetHeldAssistantBook(): void {
  held = null
}

/** Whether the book holds anything at all, without copying it (asked on every RPC call). */
export function assistantBookHasWork(): boolean {
  const book = heldBook()
  return book.instances.length + book.jobs.length + book.queue.length + book.free.length > 0
}

function heldBook(): AssistantBook {
  const file = bookFile()
  if (held?.file !== file) {
    held = { file, book: readBookFile(file) }
  }
  return held.book
}

export function readAssistantBook(): AssistantBook {
  return structuredClone(heldBook())
}

/** The same book, read without blocking. Throws where the file is there and cannot be read. */
export async function loadAssistantBook(): Promise<AssistantBook> {
  const file = bookFile()
  if (held?.file !== file) {
    let book: AssistantBook | null = emptyAssistantBook()
    try {
      book = parseAssistantBook(JSON.parse(await fsp.readFile(file, 'utf8')))
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
        throw error
      }
    }
    if (!book) {
      throw new Error('assistant-book.json is not a book')
    }
    // A change made while the file was being read is newer than what was read.
    if (held?.file !== file) {
      held = { file, book }
    }
  }
  return structuredClone(held.book)
}

function readBookFile(file: string): AssistantBook {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
      keepAside(file, 'it could not be opened')
    }
    return emptyAssistantBook()
  }
  try {
    const parsed = parseAssistantBook(JSON.parse(text))
    if (parsed) {
      return parsed
    }
    keepAside(file, 'not a book')
  } catch {
    keepAside(file, 'not valid JSON')
  }
  return emptyAssistantBook()
}

function writeAssistantBook(book: AssistantBook): void {
  const file = bookFile()
  held = { file, book: structuredClone(book) }
  try {
    mkdirSync(join(file, '..'), { recursive: true })
    const temporary = `${file}.${process.pid}.tmp`
    writeFileSync(temporary, `${JSON.stringify(book)}\n`, 'utf8')
    renameSync(temporary, file)
  } catch (error) {
    console.warn('[assistant] could not save assistant-book.json', error)
  }
}

/** Reads the book, lets `change` edit it, and saves it. All synchronous, so two callers in one
 *  process never overlap. Returns what `change` returns. */
export function updateAssistantBook<T>(change: (book: AssistantBook) => T): T {
  const book = readAssistantBook()
  const result = change(book)
  book.alerted = book.alerted.slice(-ALERTED_KEEP)
  book.usedYes = book.usedYes.slice(-USED_YES_KEEP)
  book.holds = book.holds.slice(-HOLDS_KEEP)
  writeAssistantBook(book)
  return result
}

export const readAssistantQueue = (): AssistantQueueEntry[] => readAssistantBook().queue

export function enqueueAssistantStart(entry: AssistantQueueEntry): void {
  updateAssistantBook((book) => {
    book.queue = [...book.queue.filter((queued) => queued.id !== entry.id), entry]
  })
}

export function dequeueAssistantStart(id: string): AssistantQueueEntry | null {
  return updateAssistantBook((book) => {
    const found = book.queue.find((queued) => queued.id === id) ?? null
    if (found) {
      book.queue = book.queue.filter((queued) => queued.id !== id)
    }
    return found
  })
}

export function markWorkerFree(dispatchId: string, at = Date.now()): void {
  updateAssistantBook((book) => {
    if (!book.free.some((entry) => entry.dispatchId === dispatchId)) {
      book.free.push({ dispatchId, at })
    }
  })
}
