import type { spawnProcess } from '@orca/process-host'
import type { VoiceClaudeEffort } from './voice-claude-reply'
import type { VoiceClaudeRead, VoiceClaudeStart, VoiceClaudeStatus } from './voice-claude-talks'

// The shapes the knowledge door works with, apart from the door itself (which would otherwise grow past the file limit).

export type Settings = {
  program?: string
  script: string
  args: string[]
  models: { small: string; large: string }
  dailyTokens: number
}
export type Count = { day: string; tokens: number; waitUntil: number }

export type KnowledgeClaudeAsked = { replyId: string } | { refused: string; again: number }

export type KnowledgeClaudeTalks = {
  start: () => Promise<VoiceClaudeStart>
  status: (talkId: string) => VoiceClaudeStatus | Promise<VoiceClaudeStatus>
  ask: (
    talkId: string,
    request: { system: string; prompt: string; model: string; effort: VoiceClaudeEffort }
  ) => Promise<{ replyId: string }>
  read: (talkId: string, replyId: string, after: number) => Promise<VoiceClaudeRead>
  end: (talkId: string) => Promise<void>
  dispose: () => Promise<void>
}

export type KnowledgeClaudeDoorDeps = {
  /** Orca's own data folder, or null when it has none (then the door stays shut). */
  folder: () => string | null
  talks: () => KnowledgeClaudeTalks
  /** A voice call is on: the worker waits. */
  callIsOn: () => boolean
  now?: () => number
  spawn?: typeof spawnProcess
}
