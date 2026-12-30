// What the structured host's turn hooks call for the Assistant: a message given to an agent, a turn that ended.
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { assistantInUse } from './assistant-in-use'
import { assistantTreeContext } from './assistant-context'
import { checkInstanceJobs } from './assistant-instance-watch'
import {
  type AssistantTurnHook,
  assistantChatMessage,
  assistantTurnHandedOver
} from './assistant-instance-turn'
import { assistantRole } from './assistant-tree'

/** What the structured host's turn hooks call when a message is given to an agent: it notes whose
 *  turn it is, only for an instance. */
export function assistantTurnHook(runtime: OrcaRuntimeService): AssistantTurnHook {
  return {
    ended: (sessionId) => {
      if (assistantInUse(runtime)) {
        void checkInstanceJobs(runtime, sessionId)
      }
    },
    handedOver: (sessionId, message) => {
      if (!assistantInUse(runtime)) {
        return
      }
      const tree = assistantTreeContext(runtime)
      const role = assistantRole(tree, sessionId)
      if (role === 'assistant') {
        assistantChatMessage(sessionId, message)
        return
      }
      if (role !== 'instance') {
        return
      }
      const mine = tree.canonical(sessionId)
      assistantTurnHandedOver(sessionId, message, {
        roleOf: (id) => assistantRole(tree, id),
        hasOpenJob: () =>
          (tree.book.jobs ?? []).some((job) => tree.canonical(job.instanceSessionId) === mine)
      })
    }
  }
}
