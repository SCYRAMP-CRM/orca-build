// The lines of a voice call, kept with the chat it belongs to (item 357, part F): one text-only file per chat in Orca's own data,
// `chat-voice-lines/<hash of the session id>.jsonl`, one JSON line per entry. Not in the journal database, whose strict storage would
// make older builds refuse the chat. Never logged, in no backup or upload (Orca's data folder is neither), deleted with the chat.
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  MAX_SPOKEN_CALL_LINE_CHARS,
  MAX_SPOKEN_CALL_LINES,
  type AgentJournalCallLine
} from '../../../shared/agent-session/journal/agent-journal-spoken'
import { isOrcaSessionId } from '../../../shared/agent-session/identity/orca-session-address'
import { isDefinitiveAbsence } from '../../../shared/errors/definitive-filesystem-absence'
import {
  isNativeChatScratchFolderName,
  nativeChatScratchFolderName
} from '../conversation-files/native-chat-scratch-folder'

export const CHAT_VOICE_LINES_DIR = 'chat-voice-lines'
const FILE_SUFFIX = '.jsonl'
const TOLD_SUFFIX = '.told'
const CLEARED_SUFFIX = '.cleared'
export const MAX_CHAT_VOICE_LINES = 2000
export const MAX_CHAT_VOICE_LINE_CHARS = 4000
const WHO = new Set(['you', 'voice', 'sent', 'note'])

export type ChatVoiceLine = {
  who: 'you' | 'voice' | 'sent' | 'note'
  text: string
  /** Seconds since 1970, by the voice service's clock. */
  at: number
  messageId?: string
  gone?: true
  ended?: number
}

export const chatVoiceLinesRoot = (stateDirectory: string): string =>
  join(stateDirectory, CHAT_VOICE_LINES_DIR)

/** The file of one chat. Only a real Orca session id becomes a name, and only as its hash. */
export function chatVoiceLinesPath(stateDirectory: string, sessionId: string): string {
  if (!isOrcaSessionId(sessionId)) {
    throw new Error('not a chat id')
  }
  return join(
    chatVoiceLinesRoot(stateDirectory),
    `${nativeChatScratchFolderName(sessionId)}${FILE_SUFFIX}`
  )
}

/** Beside the lines: how far the chat has been told them (one number). */
const toldPathOf = (path: string): string => `${path.slice(0, -FILE_SUFFIX.length)}${TOLD_SUFFIX}`
/** Beside the lines: up to when the owner deleted them (one number). Lines at or before it are never kept again, whoever sends them. */
const clearedPathOf = (path: string): string => `${path.slice(0, -FILE_SUFFIX.length)}${CLEARED_SUFFIX}`

export function isChatVoiceLinesFileName(name: string): boolean {
  const suffix = [FILE_SUFFIX, TOLD_SUFFIX, CLEARED_SUFFIX].find((candidate) => name.endsWith(candidate))
  return suffix !== undefined && isNativeChatScratchFolderName(name.slice(0, -suffix.length))
}

/** One entry as stored, or null when it is not one: nothing but the known fields passes. */
export function chatVoiceLineOf(value: unknown): ChatVoiceLine | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const row = value as Record<string, unknown>
  if (
    typeof row.who !== 'string' ||
    !WHO.has(row.who) ||
    typeof row.text !== 'string' ||
    typeof row.at !== 'number' ||
    !Number.isFinite(row.at)
  ) {
    return null
  }
  return {
    who: row.who as ChatVoiceLine['who'],
    text: row.text.slice(0, MAX_CHAT_VOICE_LINE_CHARS),
    at: row.at,
    ...(typeof row.messageId === 'string' && row.messageId.length <= 1100
      ? { messageId: row.messageId }
      : {}),
    ...(row.gone === true ? { gone: true as const } : {}),
    ...(typeof row.ended === 'number' && Number.isFinite(row.ended) ? { ended: row.ended } : {})
  }
}

/** The entries of a file's text. A line that does not read (a write cut short by a restart) is dropped, never fatal. The same `at` and
 *  `who` again is a newer version of that entry. */
export function parseChatVoiceLines(text: string): ChatVoiceLine[] {
  const byKey = new Map<string, ChatVoiceLine>()
  for (const raw of text.split('\n')) {
    if (!raw.trim()) {
      continue
    }
    let line: ChatVoiceLine | null = null
    try {
      line = chatVoiceLineOf(JSON.parse(raw))
    } catch {
      line = null
    }
    if (line) {
      byKey.set(`${line.at}|${line.who}`, line)
    }
  }
  return [...byKey.values()].sort((a, b) => a.at - b.at).slice(-MAX_CHAT_VOICE_LINES)
}

const queues = new Map<string, Promise<unknown>>()

/** One write at a time per file. */
function serial<T>(path: string, task: () => Promise<T>): Promise<T> {
  const run = (queues.get(path) ?? Promise.resolve()).then(task, task)
  queues.set(
    path,
    run.catch(() => {})
  )
  return run
}

async function readClearedAt(path: string): Promise<number> {
  try {
    const value = Number(JSON.parse(await readFile(clearedPathOf(path), 'utf8')).upTo)
    return Number.isFinite(value) && value > 0 ? value : 0
  } catch {
    return 0
  }
}

/** Up to when the owner deleted the lines of this chat (seconds, by the voice service's clock; 0 when never). */
export async function readChatVoiceLinesClearedAt(
  stateDirectory: string,
  sessionId: string
): Promise<number> {
  const path = chatVoiceLinesPath(stateDirectory, sessionId)
  return serial(path, () => readClearedAt(path))
}

export async function readChatVoiceLines(
  stateDirectory: string,
  sessionId: string
): Promise<ChatVoiceLine[]> {
  const path = chatVoiceLinesPath(stateDirectory, sessionId)
  return serial(path, async () => {
    try {
      return parseChatVoiceLines(await readFile(path, 'utf8'))
    } catch (error) {
      if (isDefinitiveAbsence(error)) {
        return []
      }
      throw error
    }
  })
}

/** Adds entries (or newer versions of entries) and keeps the newest MAX_CHAT_VOICE_LINES. The file is rewritten whole beside itself and
 *  renamed over the old one, so a restart in the middle leaves the old file or the new one, never half of either. */
export async function appendChatVoiceLines(
  stateDirectory: string,
  sessionId: string,
  incoming: readonly unknown[]
): Promise<number> {
  const path = chatVoiceLinesPath(stateDirectory, sessionId)
  const sent = incoming.flatMap((value) => chatVoiceLineOf(value) ?? [])
  return serial(path, async () => {
    // What the owner deleted never comes back, however late a call sends it (a call still open, a page's old copy).
    const clearedAt = await readClearedAt(path)
    const added = sent.filter((line) => line.at > clearedAt)
    let kept = ''
    try {
      kept = await readFile(path, 'utf8')
    } catch (error) {
      if (!isDefinitiveAbsence(error)) {
        throw error
      }
    }
    const merged = parseChatVoiceLines(
      `${kept}\n${added.map((line) => JSON.stringify(line)).join('\n')}`
    )
    await mkdir(chatVoiceLinesRoot(stateDirectory), { recursive: true })
    const temporary = `${path}.tmp`
    await writeFile(temporary, `${merged.map((line) => JSON.stringify(line)).join('\n')}\n`, 'utf8')
    await rename(temporary, path)
    return merged.length
  })
}

export async function removeChatVoiceLines(
  stateDirectory: string,
  sessionId: string
): Promise<void> {
  const path = chatVoiceLinesPath(stateDirectory, sessionId)
  await serial(path, async () => {
    await rm(path, { force: true, maxRetries: 3 })
    await rm(toldPathOf(path), { force: true, maxRetries: 3 })
    await rm(clearedPathOf(path), { force: true, maxRetries: 3 })
  })
}

/** The owner deletes the lines of this chat: the file and what it was told are removed, and everything up to `now` (or the newest line,
 *  if later) is marked deleted, so that it is not kept again and every device that still holds a copy drops it. Survives a restart. */
export async function clearChatVoiceLines(
  stateDirectory: string,
  sessionId: string,
  nowSeconds: number
): Promise<{ removed: number; clearedAt: number }> {
  const path = chatVoiceLinesPath(stateDirectory, sessionId)
  return serial(path, async () => {
    let lines: ChatVoiceLine[] = []
    try {
      lines = parseChatVoiceLines(await readFile(path, 'utf8'))
    } catch (error) {
      if (!isDefinitiveAbsence(error)) {
        throw error
      }
    }
    const before = await readClearedAt(path)
    const clearedAt = Math.max(nowSeconds, before, lines.at(-1)?.at ?? 0)
    await mkdir(chatVoiceLinesRoot(stateDirectory), { recursive: true })
    const temporary = `${clearedPathOf(path)}.tmp`
    await writeFile(temporary, JSON.stringify({ upTo: clearedAt }), 'utf8')
    await rename(temporary, clearedPathOf(path))
    await rm(path, { force: true, maxRetries: 3 })
    await rm(toldPathOf(path), { force: true, maxRetries: 3 })
    return { removed: lines.length, clearedAt }
  })
}

/** What the chat has not been told of the call yet: the lines newer than the last told, as the agent's note wants them (the owner's
 *  words and the voice's; a line that became a message shows as that message). `upTo` is what to mark as told once they are given. */
export async function unsentCallLines(
  stateDirectory: string,
  sessionId: string
): Promise<{ lines: AgentJournalCallLine[]; upTo: number }> {
  const path = chatVoiceLinesPath(stateDirectory, sessionId)
  return serial(path, async () => {
    let told = 0
    try {
      told = Number(JSON.parse(await readFile(toldPathOf(path), 'utf8')).upTo) || 0
    } catch {
      told = 0
    }
    let all: ChatVoiceLine[] = []
    try {
      all = parseChatVoiceLines(await readFile(path, 'utf8'))
    } catch (error) {
      if (!isDefinitiveAbsence(error)) {
        throw error
      }
    }
    const fresh = all.filter((line) => line.at > told)
    const lines = fresh
      .filter(
        (line) => (line.who === 'you' || line.who === 'voice') && !line.gone && line.text.trim()
      )
      .map((line) => ({
        who: line.who === 'you' ? ('owner' as const) : ('voice' as const),
        text: line.text.trim().slice(0, MAX_SPOKEN_CALL_LINE_CHARS)
      }))
    // The newest lines stay whole; what is left out is said.
    const left = lines.length - MAX_SPOKEN_CALL_LINES
    if (left > 0) {
      lines.splice(0, left)
      const note = `[${left} earlier lines of the call are left out] `
      lines[0] = { ...lines[0], text: `${note}${lines[0].text}`.slice(0, MAX_SPOKEN_CALL_LINE_CHARS) }
    }
    return { lines, upTo: fresh.at(-1)?.at ?? told }
  })
}

/** The chat was given the lines up to `upTo`: never again, and never backwards. */
export async function markCallLinesTold(
  stateDirectory: string,
  sessionId: string,
  upTo: number
): Promise<void> {
  const path = chatVoiceLinesPath(stateDirectory, sessionId)
  await serial(path, async () => {
    let told = 0
    try {
      told = Number(JSON.parse(await readFile(toldPathOf(path), 'utf8')).upTo) || 0
    } catch {
      told = 0
    }
    if (upTo > told) {
      await mkdir(chatVoiceLinesRoot(stateDirectory), { recursive: true })
      const temporary = `${toldPathOf(path)}.tmp`
      await writeFile(temporary, JSON.stringify({ upTo }), 'utf8')
      await rename(temporary, toldPathOf(path))
    }
  })
}
