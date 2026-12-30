import { useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { useBots } from '@/lib/bot-catalog'
import { insertNativeChatComposerDraftText } from '@/components/native-chat/drafts/native-chat-composer-draft-insertion'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { useTranslate } from '@/i18n/use-translate'
import { AssistantLivePanel } from './AssistantLivePanel'
import { ASSISTANT_MAKE_TASK_MARKER } from './assistant-format'

type Message = { role: string; blocks: unknown }

/** Above the composer of the Assistant chat only: its live list, and "Make it a task" when its last
 *  answer was unsure the message was work. Every other chat draws nothing. */
export function AssistantLiveSlot({
  sessionId,
  isWorking,
  messages
}: {
  sessionId: string
  isWorking: boolean
  messages: readonly Message[]
}): React.JSX.Element | null {
  const bots = useBots()
  const bot = bots.find((entry) => entry.assistantChat?.sessionId === sessionId)
  const last = messages.at(-1)
  const refreshKey = `${messages.length}:${isWorking ? 1 : 0}`
  const unsure = useMemo(
    () =>
      !isWorking &&
      last?.role === 'assistant' &&
      JSON.stringify(last.blocks).includes(ASSISTANT_MAKE_TASK_MARKER),
    [isWorking, last]
  )
  const t = useTranslate()
  if (!bot) {
    return null
  }
  return (
    <>
      {unsure ? (
        <div className="mx-2 mb-1.5 flex items-center gap-2 text-xs">
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() =>
              insertNativeChatComposerDraftText(
                structuredAgentSessionDraftScopeKey(sessionId),
                t('assistant.makeTask.text', 'Make that a task.')
              )
            }
          >
            {t('assistant.makeTask.button', 'Make it a task')}
          </Button>
        </div>
      ) : null}
      <AssistantLivePanel bot={bot} sessionId={sessionId} refreshKey={refreshKey} />
    </>
  )
}
