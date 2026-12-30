import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

const ChatId = lazyZodSchema(() => z.string().min(1).max(200))

export const ClaudeSubscriptionStatusParams = lazyZodSchema(() =>
  z.object({
    chatId: ChatId.optional(),
    fresh: z.boolean().optional(),
    /** Also say whether the person may choose their subscription (Settings reads it; a chat does not). */
    choice: z.boolean().optional()
  })
)

/** Where the person's Claude chats get their login: this computer's own (`local`) or the CRM's subscriptions (`crm`). */
export const ClaudeSubscriptionSetSourceParams = lazyZodSchema(() =>
  z.object({ source: z.enum(['local', 'crm']) })
)

export const ClaudeSubscriptionChatsParams = lazyZodSchema(() => z.object({}))

/** The person's own choice of subscription: an id the service lists, or null for Automatic. Whose choice it is comes from the CRM sign-in. */
export const ClaudeSubscriptionSetPreferredParams = lazyZodSchema(() =>
  z.object({ subscriptionId: z.string().uuid().nullable() })
)
