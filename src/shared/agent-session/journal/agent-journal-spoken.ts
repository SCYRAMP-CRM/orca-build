// A message said aloud in a voice call. It is stored with the message, so every device can mark it, and the agent alone
// gets a note ahead of the words: that they were heard and not typed, and what was said in the call since the last message.
import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export type AgentJournalCallLine = { who: 'owner' | 'voice'; text: string }
/** `job`: how the voice service asks the agent to run this one beside its other work. */
export type AgentJournalSpoken = { call?: AgentJournalCallLine[]; job?: string }

export const MAX_SPOKEN_CALL_LINES = 40
export const MAX_SPOKEN_CALL_LINE_CHARS = 1200
export const MAX_SPOKEN_JOB_CHARS = 2000

/** Hosts that do not advertise this refuse the field, so a client sends it only to those that do. */
export const AGENT_SESSION_SPOKEN_SEND_RUNTIME_CAPABILITY = 'agent-session.spoken-send.v1' as const

/** Hosts that keep the lines of a voice call with the chat (chatVoiceLines.append and .read); a client without it keeps its own copy. */
export const CHAT_VOICE_LINES_RUNTIME_CAPABILITY = 'chat-voice-lines.v1' as const
/** Hosts that delete the lines of a call for real (chatVoiceLines.delete); a client without it can only delete its own browser copy. */
export const CHAT_VOICE_LINES_DELETE_RUNTIME_CAPABILITY = 'chat-voice-lines-delete.v1' as const

const callLine = lazyZodSchema(() =>
  z
    .object({
      who: z.enum(['owner', 'voice']),
      text: z.string().min(1).max(MAX_SPOKEN_CALL_LINE_CHARS)
    })
    .strict()
)

export const SpokenMark = lazyZodSchema(() =>
  z
    .object({
      call: z.array(callLine).max(MAX_SPOKEN_CALL_LINES).optional(),
      job: z.string().min(1).max(MAX_SPOKEN_JOB_CHARS).optional()
    })
    .strict()
)

const inert = (text: string): string => text.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim()

const HEARD =
  'The person said the message below aloud in a voice call; speech recognition wrote it down, so a word may be misheard. If a name, a figure or an instruction that is hard to undo looks unclear, ask before acting on it. You are the one they are talking to: your answer is read aloud in short, so make its first sentence say the main point by itself, in plain words.'

/** What the agent is told ahead of a spoken message; never shown in the chat. */
export function spokenMessageNote(spoken: AgentJournalSpoken): string {
  const lines = (spoken.call ?? []).map(
    ({ who, text }) => `${who === 'owner' ? 'They said' : 'You said'}: ${inert(text)}`
  )
  const call =
    lines.length > 0
      ? `\nSaid in the call since the last message, for your information only:\n${lines.join('\n')}`
      : ''
  const job = spoken.job ? `\n${inert(spoken.job)}` : ''
  return `<orca_context>${HEARD}${call}${job}</orca_context>`
}

/** What the agent is told ahead of a message the person typed, when a call went on since the last message: only those lines. */
export function callLinesNote(call: readonly AgentJournalCallLine[]): string {
  const lines = call.map(
    ({ who, text }) => `${who === 'owner' ? 'They said' : 'You said'}: ${inert(text)}`
  )
  return `<orca_context>\nSaid in the call since the last message, for your information only:\n${lines.join('\n')}</orca_context>`
}

/** The newest lines that fit, each cut to the limit. Read leniently: they come from the voice service. */
export function spokenCallLines(lines: unknown): AgentJournalCallLine[] {
  if (!Array.isArray(lines)) {
    return []
  }
  const kept: AgentJournalCallLine[] = []
  for (const line of lines) {
    const text = typeof line?.text === 'string' ? line.text.trim() : ''
    if (text && (line.who === 'owner' || line.who === 'voice')) {
      kept.push({ who: line.who, text: text.slice(0, MAX_SPOKEN_CALL_LINE_CHARS) })
    }
  }
  return kept.slice(-MAX_SPOKEN_CALL_LINES)
}

export function spokenOf(call: unknown, job?: unknown): AgentJournalSpoken {
  const lines = spokenCallLines(call)
  const note = typeof job === 'string' ? job.trim().slice(0, MAX_SPOKEN_JOB_CHARS) : ''
  return { ...(lines.length > 0 ? { call: lines } : {}), ...(note ? { job: note } : {}) }
}
