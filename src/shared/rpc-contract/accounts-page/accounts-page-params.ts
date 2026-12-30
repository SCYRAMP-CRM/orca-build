import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const AccountsListParams = lazyZodSchema(() =>
  z.object({ tab: z.enum(['email', 'platforms', 'codebases']) })
)

export const AccountsPingParams = lazyZodSchema(() =>
  z.object({ key: z.string().regex(/^(records|other-\d)$/) })
)
