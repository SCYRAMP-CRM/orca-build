import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

const id = () => z.string().trim().min(1).max(256)
export const AgentsQuickAskParams = lazyZodSchema(() =>
  z
    .object({
      instanceId: id(),
      text: z.string().trim().min(1).max(20_000),
      requestKey: z.string().trim().min(1).max(200),
      floorId: id().optional(),
      home: z.boolean().optional()
    })
    .strict()
    .refine((input) => !(input.home && input.floorId), { message: 'Choose Home or one Floor.' })
)
export const AgentsQuickListParams = lazyZodSchema(() =>
  z
    .object({
      instanceId: id(),
      limit: z.number().int().min(1).max(200).optional(),
      cursor: z.string().max(400).optional()
    })
    .strict()
)
export const AgentsQuickStatusParams = lazyZodSchema(() =>
  z.object({ instanceId: id(), assignmentId: id() }).strict()
)
