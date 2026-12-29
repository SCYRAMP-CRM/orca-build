import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

/** One door to the knowledge engine: its own methods and their values are checked by the engine. */
export const KnowledgeCallParams = lazyZodSchema(() =>
  z.object({
    method: z.string().regex(/^[a-zA-Z.]{1,60}$/),
    params: z.record(z.string(), z.unknown()).optional()
  })
)
