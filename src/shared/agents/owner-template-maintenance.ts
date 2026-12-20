import { z } from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

// Only the authenticated host command socket handles this verb. It is absent from the RPC catalog.
export const OWNER_TEMPLATE_MAINTENANCE = 'local.ownerTemplates'

export const maintenanceRequest = lazyZodSchema(() => {
  const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,127}$/)
  const target = z.strictObject({
    instanceId: id,
    expectedName: z.string().regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .&()'-]{0,79}$/u)
  })
  return z.strictObject({
    manifest: z.strictObject({
      organizationId: id,
      ownerUserId: id,
      targets: z.array(target).min(1).max(100)
    }),
    action: z.enum(['setup', 'rollback']),
    review: z.discriminatedUnion('dryRun', [
      z.strictObject({ dryRun: z.literal(true) }),
      z.strictObject({ dryRun: z.literal(false), confirm: z.string().regex(/^[a-f0-9]{64}$/) })
    ])
  })
})

export type MaintenanceRequest = z.infer<typeof maintenanceRequest>
export type MaintenanceResult = {
  action: MaintenanceRequest['action']
  dryRun: boolean
  reviewId?: string
  rows: {
    instanceId: string
    expectedName: string
    engine: string
    change: 'created' | 'linked' | 'reverted' | 'untouched'
  }[]
}
