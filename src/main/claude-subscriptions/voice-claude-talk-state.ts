import type { ClaudeSubscriptionSource } from '../../shared/claude-subscriptions/claude-subscription-status'
import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'
import type { ClaudeSubscriptionCause } from './claude-subscription-cause'
import type { ClaudeSubscriptionPasses } from './claude-subscription-pass'
import type { VoiceClaudeLease } from './voice-claude-lease'
import type { VoiceClaudeLive } from './voice-claude-live'
import type {
  runVoiceClaudeReply,
  VoiceClaudeReplyDeps,
  VoiceClaudeUse
} from './voice-claude-reply'

/** What a program that may not take the open call's talk is told. */
export const VOICE_CLAUDE_CALL_OPEN =
  'A call is open on this computer, so the voice cannot be used for anything else until it ends.'
/** What the older call is told when the owner's own call takes over. */
export const VOICE_CLAUDE_CALL_MOVED = 'You started a call on another device, so I carry on there.'
export const TALK_ENDED = 'The talk has ended.'
/** An older talk's running answer is given this long to finish after the owner's call took over. */
export const VOICE_CLAUDE_HANDOVER_MS = 30_000

/** Who asks for a talk. `service` is the asking voice service's own name for itself; `ownCall` is set by the server alone. */
export type VoiceClaudeCaller = { service?: string; ownCall?: boolean }

/** The voice service asks for its talk at least this often (a status check every few seconds); silence for this long ends the talk. */
export const VOICE_CLAUDE_TTL_MS = 60_000
/** A read of a reply waits at most this long for new words (long poll). */
export const VOICE_CLAUDE_READ_WAIT_MS = 15_000
/** A prepared reply whose words do not come is dropped (and its Claude process ended) after this long. */
export const VOICE_CLAUDE_HOLD_MS = 20_000
/** The same person signing in again: the talk waits this long for the new sign-in (a login to the CRM takes a few seconds). */
export const VOICE_CLAUDE_SIGN_IN_AGAIN_MS = 30_000

export type VoiceClaudeOwner = { credential: ClaudeSubscriptionCredential | null; waiting: boolean }

export type VoiceClaudeTalksDeps = {
  owner: () => VoiceClaudeOwner | Promise<VoiceClaudeOwner>
  /** Where the person's Claude chats get their login; the voice is only on the CRM's subscription. */
  source: () => ClaudeSubscriptionSource | Promise<ClaudeSubscriptionSource>
  passes: ClaudeSubscriptionPasses
  fetch?: typeof fetch
  computer: () => string
  reply: VoiceClaudeReplyDeps
  now?: () => number
  ttlMs?: number
  sweepMs?: number
  renewMs?: number
  readWaitMs?: number
  /** Models a caller may name besides the voice's own (the knowledge worker's talk); none for the voice. */
  mayUse?: (model: string) => boolean
  /** Whose lease this is at the service (`voice` unless said). */
  leaseName?: string
  /** A reply is over: what it took where Claude said so, and whether the subscription had no more to give. */
  onReplyEnd?: (use: VoiceClaudeUse | undefined, full: boolean) => void
  /** How long one reply may take. */
  replyTimeoutMs?: number
  /** How long a prepared reply waits for its words (tests make it short). */
  holdMs?: number
  /** How long a talk waits for the same person's new sign-in (tests make it short). */
  signInAgainMs?: number
  /** A takeover or a refusal, by kind only: never words, names or ids. */
  log?: (kind: string) => void
  /** Tests only: stand-ins for the version check and the Claude process. */
  isolated?: () => Promise<boolean>
  runReply?: typeof runVoiceClaudeReply
  openLive?: ConstructorParameters<typeof VoiceClaudeLive>[1]['open']
}

export type VoiceClaudeStart =
  | { ok: true; talkId: string; subscription: string }
  | { ok: false; code: string; message: string; cause?: ClaudeSubscriptionCause }

export type VoiceClaudeStatus =
  /** `refused`: how often another program was turned away because this talk was in use (absent: never). */
  | { state: 'active'; refused?: number }
  | { state: 'stopped'; message: string }
  | { state: 'unknown'; message: string }

export type VoiceClaudeRead = {
  /** Words that came after `after`. */
  text: string
  /** Pass this as `after` next time. */
  next: number
  done: boolean
  /** Set when the reply failed; `plain` words are meant to be said as they are. */
  error?: { message: string; plain: boolean }
  /** With the last words of a finished reply: what it took. */
  use?: VoiceClaudeUse
}

export type Reply = {
  use?: VoiceClaudeUse
  id: string
  /** An answer of the open conversation: stopping it must leave the conversation usable. */
  live: boolean
  /** Set while the Claude process is started and waiting for the words (`ask` with a system only). */
  hold?: {
    resolve: (prompt: string) => void
    reject: (error: Error) => void
    timer: ReturnType<typeof setTimeout>
  }
  text: string
  done: boolean
  error?: { message: string; plain: boolean }
  abort: AbortController
  wake: (() => void)[]
}

export type Talk = {
  id: string
  /** The voice service that holds it, by its own name (absent: it did not say). */
  service: string | undefined
  refused: number
  /** Set once the owner's call took over: the running answer finishes, then the conversation is closed. */
  handover: ReturnType<typeof setTimeout> | null
  credentialId: string
  /** The CRM person the talk is for: a new sign-in of the same person (same id, valid) is followed; anyone else's ends the talk. */
  userId: string | undefined
  /** Set while the person's sign-in has ended because they are signing in again: until then no new reply is asked. */
  waitingForSignInUntil: number | null
  /** The sign-in the talk began on, kept in memory only to hand its lease back if that sign-in goes away. */
  signedInAs: ClaudeSubscriptionCredential
  lease: VoiceClaudeLease
  /** The lent token: memory only, read by nothing but this module's own Claude process start. */
  token: string | null
  stopped: string | null
  lastSeen: number
  replies: Map<string, Reply>
  /** A move to another subscription that a full one asked for; the next reply waits for it. */
  moving: Promise<void> | null
  /** The one conversation kept open for the whole call, once the voice service has opened it. */
  live: VoiceClaudeLive | null
  /** The newest question asked in it. A cancel of an older reply must not stop the conversation's newer question that waits. */
  lastLive: string | null
}

export const NOT_SIGNED_IN = 'Sign in to the CRM in Orca first, then start the talk again.'
export const CHOSE_LOCAL =
  "Claude chats are set to this computer's own login (Settings, Subscription). The voice runs only on the shared subscription, so switch that to the CRM first."
export const NO_PREPARED_REPLY = 'That reply was not prepared, or its time ran out.'
export const SIGNING_IN_AGAIN = 'The CRM sign-in is being renewed. Ask again in a moment.'
export const NO_TALK = 'There is no talk to answer for. Start the talk again.'
/** The voice service's connector tells this one apart (it opens the conversation again), so its first words must stay as they are. */
export const CONVERSATION_NOT_OPEN = 'The conversation is not open. Open it again.'
