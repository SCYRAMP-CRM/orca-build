import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

const ChatId = z.string().min(1).max(200)

export const ClaudeSubscriptionStatusParams = lazyZodSchema(() =>
  z.object({ chatId: ChatId.optional(), fresh: z.boolean().optional() })
)

/** Where the person's Claude chats get their login: this computer's own (`local`) or the CRM's subscriptions (`crm`). */
export const ClaudeSubscriptionSetSourceParams = lazyZodSchema(() =>
  z.object({ source: z.enum(['local', 'crm']) })
)

export const ClaudeSubscriptionChatsParams = lazyZodSchema(() => z.object({}))
