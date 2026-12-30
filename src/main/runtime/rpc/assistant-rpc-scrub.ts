// The Assistant's reads, held on the host (step 10): an answer to a call from the Assistant's own
// session leaves out what belongs to other people. Beside the guard that refuses its other methods.
import { assistantInUse } from '../../bots/assistant/assistant-in-use'
import { lazyChatRoot } from '../../bots/assistant/assistant-session-root'
import type { Bot } from '../../../shared/bot-types'
import { scrubForAssistant } from '../../bots/assistant/assistant-privacy'
import { readDispatchStarters } from '../orchestration/db/dispatch-context/dispatch-starters'
import type { OrchestrationDb } from '../orchestration/db/orchestration-db'
import { isBotAssistantSession } from '../../../shared/bots/bot-assistant'

/** The reads of the Assistant that can carry another person's work. */
const SCRUBBED_METHODS = new Set([
  'orchestration.workerRead',
  'orchestration.workerShow',
  'orchestration.workerList',
  'bots.items.overview',
  'bots.asks',
  'bots.chats',
  'bots.work.list'
])

export function isScrubbedAssistantRead(method: string): boolean {
  return method.startsWith('bots.items.') || SCRUBBED_METHODS.has(method)
}

export function scrubAssistantAnswer(
  runtime: {
    bots?: { list(): readonly Pick<Bot, 'assistantChat'>[] }
    getOrchestrationDb?: () => OrchestrationDb
  },
  request: { method: string; orchestrationCompatibilityEvidence?: { agentSessionId?: string } },
  pairedDeviceId: string | undefined,
  answer: unknown
): unknown {
  const session = request.orchestrationCompatibilityEvidence?.agentSessionId
  if (
    pairedDeviceId !== undefined ||
    !session ||
    !isScrubbedAssistantRead(request.method) ||
    !assistantInUse()
  ) {
    return answer
  }
  const bots = runtime.bots?.list() ?? []
  const canonical = lazyChatRoot()
  if (
    !bots.some((bot) => isBotAssistantSession(bot, session, canonical)) ||
    !runtime.getOrchestrationDb
  ) {
    return answer
  }
  const db = runtime.getOrchestrationDb()
  return scrubForAssistant(answer, { starterOf: (ids) => readDispatchStarters(db, ids) }).value
}
