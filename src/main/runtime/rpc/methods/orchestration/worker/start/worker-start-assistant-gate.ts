import type { z } from 'zod'
import { runWithAssistantGate } from '../../../../../../bots/assistant/assistant-start-gate'
import type { RpcContext } from '../../../../core'
import type { WorkerStartParams } from '../../../../../../../shared/rpc-contract/orchestration/orchestration-worker-start-params'
import type { WorkerFollowUp } from '../follow-up/worker-follow-up-placement'
import { decideStartMode } from './worker-chat-lineage'
import { snapshotCoordinatorChatPermission } from './worker-chat-permission'

export type StartPermission = ReturnType<typeof snapshotCoordinatorChatPermission>
type StartParams = z.infer<typeof WorkerStartParams>
export type GatedStart = { permission: StartPermission }
/** `assistantGate`: the Assistant's gate already let this start through (a start taken out of its line). */
export type WorkerStartContext = Pick<
  RpcContext,
  | 'runtime'
  | 'orchestrationMutation'
  | 'callerScope'
  | 'orchestrationCompatibilityEvidence'
  | 'orchestrationCaller'
> & { assistantGate?: 'passed' }

/** A start under the Assistant's gate: refused, put in line, or started under the hold (step 6). `run` is
 *  the start itself; it gets the permission this start inherits (the tree's ask mode, or the coordinator's). */
export function startUnderAssistantGate(
  run: (
    params: StartParams,
    ctx: WorkerStartContext,
    followUp: WorkerFollowUp | undefined,
    gated: GatedStart
  ) => Promise<unknown>,
  asked: StartParams,
  ctx: WorkerStartContext,
  startFollowUp: WorkerFollowUp | undefined
): Promise<unknown> {
  const { runtime, orchestrationCaller } = ctx
  // Taken before anything awaits: a permission switch during preflight must not change what this start inherits.
  const inherited =
    asked.on || asked.terminal ? undefined : snapshotCoordinatorChatPermission(orchestrationCaller)
  const inTerminal = (): boolean =>
    decideStartMode(
      runtime,
      runtime.getOrchestrationDb(),
      // The tree's workers are Claude: the mode is decided for that agent.
      { ...asked, agent: asked.agent ?? 'claude' },
      orchestrationCaller,
      startFollowUp
    ).mode.mode === 'terminal'
  return runWithAssistantGate(
    runtime,
    asked,
    orchestrationCaller,
    inTerminal,
    (params, permission) =>
      run(params, ctx, startFollowUp, { permission: permission ?? inherited }),
    // A start the line takes out gets the same treatment, and never waits again.
    { noQueue: ctx.assistantGate === 'passed' }
  )
}
