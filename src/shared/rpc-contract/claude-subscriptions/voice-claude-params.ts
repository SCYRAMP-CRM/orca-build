import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

const TalkId = lazyZodSchema(() => z.string().min(1).max(64))
const ReplyId = lazyZodSchema(() => z.string().min(1).max(64))

/** How much Claude thinks before it speaks. Haiku 5.5 cannot switch thinking off on a subscription; this is the control there is. */
export const VoiceClaudeEffort = lazyZodSchema(() => z.enum(['low', 'medium', 'high']))

/** A Claude family and version, never anything else (no Fable): the voice may use Haiku, Sonnet or Opus. */
export const VoiceClaudeModel = lazyZodSchema(() =>
  z
    .string()
    .max(64)
    .regex(/^claude-(haiku|sonnet|opus)-[0-9-]+$/)
)

// `service`: the voice service's own name for this run of it. `serviceKey`: only the voice service the server started has it, and it
// is what lets the owner's call take a talk another program holds. Never logged.
export const VoiceClaudeStartParams = lazyZodSchema(() =>
  z.object({
    service: z.string().min(1).max(64).optional(),
    serviceKey: z.string().max(128).optional()
  })
)
export const VoiceClaudeTalkParams = lazyZodSchema(() => z.object({ talkId: TalkId }))
// A reply is asked in one call (system and prompt), or in two: first the system alone (Orca starts the Claude process and holds it
// while the person is still speaking), then the replyId it answered with and the prompt.
export const VoiceClaudeAskParams = lazyZodSchema(() =>
  z.object({
    talkId: TalkId,
    system: z.string().max(24_000).optional(),
    prompt: z.string().min(1).max(20_000).optional(),
    replyId: ReplyId.optional(),
    effort: VoiceClaudeEffort.optional()
  })
)
/** The whole chat as text, and one turn of the call; far more than anyone speaks, far less than would hurt. */
const CHAT_CHARS = 1_000_000
const TURN_CHARS = 200_000

// One conversation kept open for the call: opened with the instructions and the chat, then only what is new is said.
export const VoiceClaudeOpenParams = lazyZodSchema(() =>
  z.object({
    talkId: TalkId,
    // The instructions go on the program's command line, which Windows limits; the chat goes in as a message.
    system: z.string().min(1).max(24_000),
    first: z.string().max(CHAT_CHARS),
    effort: VoiceClaudeEffort.optional(),
    model: VoiceClaudeModel.optional()
  })
)
// The model the open conversation answers with from its next answer on; the effort and everything said so far stay.
export const VoiceClaudeModelParams = lazyZodSchema(() =>
  z.object({ talkId: TalkId, model: VoiceClaudeModel })
)
export const VoiceClaudeSayParams = lazyZodSchema(() =>
  z.object({ talkId: TalkId, text: z.string().min(1).max(TURN_CHARS) })
)
export const VoiceClaudeReadParams = lazyZodSchema(() =>
  z.object({ talkId: TalkId, replyId: ReplyId, after: z.number().int().min(0).max(1_000_000) })
)
export const VoiceClaudeCancelParams = lazyZodSchema(() =>
  z.object({ talkId: TalkId, replyId: ReplyId })
)
