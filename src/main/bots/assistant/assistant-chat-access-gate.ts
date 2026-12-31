// Who may change a chat's access, and when. The host has already found the caller to be the
// Assistant chat; this asks two more things before anything changes: that the call carries the key
// of that chat's own tool server, and that the owner started the turn and nobody else wrote into it.
import { InvalidArgumentError } from '../../runtime/rpc/core'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { setAssistantChatAccess, type ChatAccess } from './assistant-chat-access'
import { isOwnersTurn } from './assistant-owner-turn'
import { assistantToolKeyHolds } from './assistant-tool-key'

export const NOT_THE_ASSISTANTS_TOOL =
  'Only the Assistant chat’s own tool changes access. If you are the Assistant, its tools are from before this update: ask your owner to send one more message in a moment.'
export const NOT_THE_OWNERS_TURN =
  'Access changes only in a reply your owner started, with nothing else written into it. Tell them what you would change and ask them to say so here.'

export async function changeChatAccessForOwner(
  runtime: OrcaRuntimeService,
  input: {
    callerSessionId: string
    toolKey?: string | undefined
    chats: 'all' | string[]
    access: ChatAccess
  }
) {
  if (!(await assistantToolKeyHolds(input.callerSessionId, input.toolKey))) {
    throw new InvalidArgumentError(NOT_THE_ASSISTANTS_TOOL)
  }
  if (!(await isOwnersTurn(runtime, input.callerSessionId))) {
    throw new InvalidArgumentError(NOT_THE_OWNERS_TURN)
  }
  return setAssistantChatAccess(runtime, input.callerSessionId, input)
}
