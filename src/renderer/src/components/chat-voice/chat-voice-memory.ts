// What this browser remembers for the voice: the choices for the voice pipeline, the microphone, and
// the spoken turns of recent chats so the panel still shows them after a call.

import { reconcileKeptTurns } from './in-chat/chat-voice-reconcile'

const SETTINGS = 'orca:chat-voice:settings'
const MICROPHONE = 'orca:chat-voice:microphone'
const HISTORY = 'orca:chat-voice:history'
const TURNS_PER_CHAT = 200
const CHATS = 20

export type ChatVoiceTurn = {
  who: 'you' | 'voice' | 'sent' | 'note'
  text: string
  /** Seconds since 1970, by the voice service's clock. */
  at: number
  /** A "sent" line: the chat's own id for the message it became, once the chat gave it (item 358). */
  messageId?: string
  /** The service replaced this line with a joined one: the chat's own view of the call leaves it out (item 358). */
  gone?: boolean
  /** The end of a call, this page's own line: how many seconds it lasted (item 358). */
  ended?: number
}

export type ChatVoiceRecord = {
  what: string
  answer: string
  by: string
  words: string
  at: number
}

export type ChatVoicePanelData = {
  status: string
  tasks: {
    n: number
    title: string
    state: string
    since: number
    ended?: number | null
    told: boolean
  }[]
  records: ChatVoiceRecord[]
  lines: ChatVoiceTurn[]
  cancel: boolean
  asked: string | null
  waitingToSay: number
  notesOff: boolean
  /** The voice is paused (item 352): silent, and deaf except to three spoken commands. */
  paused?: boolean
  /** The call mode the service is in: "normal" or "listen-done". */
  mode?: string
  /** Long honest work with its name, shown as working. */
  work?: string | null
  /** What is wrong, and whether the call carries on, needs the owner or has stopped trying. */
  error?: {
    code: string
    say: string
    next: 'carries_on' | 'needs_you' | 'stopped'
    retry: boolean
  } | null
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Storage full or blocked: the choice lasts until the page is closed.
  }
}

function readJson(key: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(read(key) ?? '{}')
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** Only what differs from the service's defaults. */
export function loadVoiceSettings(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(readJson(SETTINGS)).filter(
      // "input" (Hands-free or Button) was a saved choice once; every call now starts in Normal and the mode is switched in the call.
      (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[0] !== 'input'
    )
  )
}

export const saveVoiceSettings = (settings: Record<string, string>): void =>
  write(SETTINGS, JSON.stringify(settings))

export const saveVoiceHistory = (history: Record<string, ChatVoiceTurn[]>): void =>
  write(HISTORY, JSON.stringify(history))

export const loadMicrophoneId = (): string => read(MICROPHONE) ?? ''
export const saveMicrophoneId = (id: string): void => write(MICROPHONE, id)

export function loadVoiceHistory(): Record<string, ChatVoiceTurn[]> {
  return Object.fromEntries(
    Object.entries(readJson(HISTORY)).filter((entry): entry is [string, ChatVoiceTurn[]] =>
      Array.isArray(entry[1])
    )
  )
}

/** Adds the lines and answers a panel report holds that are not kept yet. */
export function mergeVoiceHistory(
  history: Record<string, ChatVoiceTurn[]>,
  chatKey: string,
  panel: Pick<ChatVoicePanelData, 'lines' | 'records'>
): Record<string, ChatVoiceTurn[]> {
  const kept = history[chatKey] ?? []
  const known = reconcileKeptTurns(
    chatKey,
    kept,
    panel.lines,
    new Set(panel.records.map((record) => record.at))
  )
  const seen = new Set(known.map((turn) => `${turn.at} ${turn.who}`))
  const fresh: ChatVoiceTurn[] = []
  const add = (turn: ChatVoiceTurn) => {
    const key = `${turn.at} ${turn.who}`
    if (!seen.has(key)) {
      seen.add(key)
      fresh.push(turn)
    }
  }
  for (const line of panel.lines) {
    add({
      who: line.who,
      text: line.text,
      at: line.at,
      ...(line.messageId ? { messageId: line.messageId } : {})
    })
  }
  for (const record of panel.records) {
    const words = record.words ? `, you said “${record.words}”` : ''
    add({
      who: 'note',
      at: record.at,
      text: `${record.answer === 'approved' ? 'Approved' : record.answer} by ${record.by}${words} · ${record.what}`
    })
  }
  if (fresh.length === 0 && known === kept) {
    return history
  }
  const turns = [...known, ...fresh].sort((a, b) => a.at - b.at).slice(-TURNS_PER_CHAT)
  const others = Object.entries(history).filter(([chat]) => chat !== chatKey)
  const next = Object.fromEntries([...others.slice(-(CHATS - 1)), [chatKey, turns]])
  write(HISTORY, JSON.stringify(next))
  return next
}
