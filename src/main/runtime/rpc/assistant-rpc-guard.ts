import { assistantInUse } from '../../bots/assistant/assistant-in-use'
import { lazyChatRoot } from '../../bots/assistant/assistant-session-root'
import {
  ASSISTANT_REFUSAL,
  ASSISTANT_RPC_METHODS,
  isBotAssistantSession
} from '../../../shared/bots/bot-assistant'
import type { Bot } from '../../../shared/bot-types'
import { InvalidArgumentError } from './core'

/** Whether `sessionId` is a bot's Assistant chat. */
export function isAssistantSessionOf(
  bots: readonly Pick<Bot, 'assistantChat'>[],
  sessionId: string | undefined
): boolean {
  if (sessionId === undefined) {
    return false
  }
  const canonical = lazyChatRoot()
  return bots.some((bot) => isBotAssistantSession(bot, sessionId, canonical))
}

/**
 * The Assistant's tool list, held on the host: a call that names the Assistant's own session (by the
 * evidence its MCP server sends, or the session a method takes as a parameter) may make only the
 * methods its tools need. Anything else is refused before it is routed, so a tool added to Orca later,
 * or a call forged by a command, cannot do more for the Assistant than its list allows.
 */
export function assertAssistantMayCall(
  // Runtime test fakes may omit the bots.
  runtime: { bots?: { list(): readonly Pick<Bot, 'assistantChat'>[] } },
  request: { method: string; orchestrationCompatibilityEvidence?: { agentSessionId?: string } },
  pairedDeviceId: string | undefined,
  params?: unknown
): void {
  if (
    pairedDeviceId !== undefined ||
    ASSISTANT_RPC_METHODS.has(request.method) ||
    !assistantInUse()
  ) {
    return
  }
  const bots = runtime.bots?.list() ?? []
  if (!bots.some((bot) => bot.assistantChat)) {
    return
  }
  const named =
    typeof params === 'object' && params !== null && 'callerSessionId' in params
      ? params.callerSessionId
      : undefined
  for (const id of [request.orchestrationCompatibilityEvidence?.agentSessionId, named]) {
    if (typeof id === 'string' && isAssistantSessionOf(bots, id)) {
      throw new InvalidArgumentError(ASSISTANT_REFUSAL)
    }
  }
}
