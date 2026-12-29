import { z } from 'zod'

export const AccountsListParams = z.object({ tab: z.enum(['email', 'platforms', 'codebases']) })

export const AccountsPingParams = z.object({ key: z.string().regex(/^(records|other-\d)$/) })
