import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

const TalkId = z.string().min(1).max(64)
const ReplyId = z.string().min(1).max(64)

export const VoiceClaudeStartParams = lazyZodSchema(() => z.object({}))
export const VoiceClaudeTalkParams = lazyZodSchema(() => z.object({ talkId: TalkId }))
// A reply is asked in one call (system and prompt), or in two: first the system alone (Orca starts the Claude process and holds it
// while the person is still speaking), then the replyId it answered with and the prompt.
export const VoiceClaudeAskParams = lazyZodSchema(() =>
  z.object({
    talkId: TalkId,
    system: z.string().max(24_000).optional(),
    prompt: z.string().min(1).max(20_000).optional(),
    replyId: ReplyId.optional()
  })
)
export const VoiceClaudeReadParams = lazyZodSchema(() =>
  z.object({ talkId: TalkId, replyId: ReplyId, after: z.number().int().min(0).max(1_000_000) })
)
export const VoiceClaudeCancelParams = lazyZodSchema(() =>
  z.object({ talkId: TalkId, replyId: ReplyId })
)
