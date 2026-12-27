import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

const ChatId = z.string().min(1).max(200)

export const ClaudeSubscriptionStatusParams = lazyZodSchema(() =>
  z.object({ chatId: ChatId.optional(), fresh: z.boolean().optional() })
)

export const ClaudeSubscriptionPickParams = lazyZodSchema(() =>
  z.object({ chatId: ChatId, subscriptionId: z.string().min(1).max(80) })
)

export const ClaudeSubscriptionChatsParams = lazyZodSchema(() => z.object({}))
