import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

const TalkId = lazyZodSchema(() => z.string().min(1).max(64))
/** What Orca handed the worker it started; without it no call is answered. */
const Ticket = lazyZodSchema(() => z.string().min(1).max(64))
const ReplyId = lazyZodSchema(() => z.string().min(1).max(64))

export const KnowledgeClaudeStartParams = lazyZodSchema(() => z.object({ ticket: Ticket }))
export const KnowledgeClaudeTalkParams = lazyZodSchema(() =>
  z.object({ ticket: Ticket, talkId: TalkId })
)
export const KnowledgeClaudeAskParams = lazyZodSchema(() =>
  z.object({
    ticket: Ticket,
    talkId: TalkId,
    model: z.string().min(1).max(64),
    // The system text goes on Claude's command line, so it stays short; the prompt goes in by the process's input.
    system: z.string().min(1).max(12_000),
    prompt: z.string().min(1).max(240_000)
  })
)
export const KnowledgeClaudeReadParams = lazyZodSchema(() =>
  z.object({
    ticket: Ticket,
    talkId: TalkId,
    replyId: ReplyId,
    after: z.number().int().min(0).max(1_000_000)
  })
)
