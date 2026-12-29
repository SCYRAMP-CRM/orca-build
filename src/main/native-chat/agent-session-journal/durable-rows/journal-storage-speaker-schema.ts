// How a stored message was given: typed where and by whom, or said aloud in a voice call.
import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'

export const storedTypedBy = lazyZodSchema(() =>
  z
    .discriminatedUnion('by', [
      z.object({ by: z.literal('host') }),
      z.object({
        by: z.literal('device'),
        deviceId: z.string(),
        account: z.string().optional(),
        accountId: z.string().optional(),
        own: z.boolean().optional(),
        computer: z.string().optional(),
        phone: z.string().optional()
      }),
      z.object({
        by: z.literal('agent'),
        deviceId: z.string().optional(),
        own: z.boolean().optional()
      })
    ])
    .optional()
)

export const storedSpoken = lazyZodSchema(() =>
  z
    .object({
      call: z.array(z.object({ who: z.enum(['owner', 'voice']), text: z.string() })).optional(),
      job: z.string().optional()
    })
    .optional()
)
