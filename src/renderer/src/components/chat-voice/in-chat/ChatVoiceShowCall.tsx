// "Show the call" in the call settings (item 358): the panel as today, or the whole call inside the chat. It changes at once, also
// during a call, and is remembered on this device. The lines the chat shows are saved with the chat on the owner's server and can be
// deleted here: from the server, from this device and from the call that is open.
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useTranslate } from '@/i18n/use-translate'
import { useChatVoiceStore } from '../chat-voice-store'
import { useClearedLinesStore } from './chat-voice-cleared-store'
import { deleteSavedCallText } from './chat-voice-delete-lines-run'
import { OFFER_SEPARATE, useShowCallStore, type ShowCall } from './chat-voice-in-chat-store'

export function ChatVoiceShowCall(): React.JSX.Element {
  const t = useTranslate()
  const mode = useShowCallStore((s) => s.mode)
  const kept = useChatVoiceStore((s) => Object.values(s.history).some((turns) => turns.length > 0))
  const onServer = useClearedLinesStore((s) => Object.keys(s.held).length > 0)
  const [sure, setSure] = useState(false)
  const [notDeleted, setNotDeleted] = useState(0)
  return (
    <div data-chat-voice-show-call="" className="flex flex-col gap-1.5">
      {OFFER_SEPARATE ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span id="chat-voice-show-call" className="text-sm">
            {t('components.chatVoice.inChat.showCall', 'Show the call')}
          </span>
          <ToggleGroup
            type="single"
            variant="segmented-card"
            value={mode}
            aria-labelledby="chat-voice-show-call"
            className="w-60 max-w-full"
            onValueChange={(value) => {
              // A tap on the choice already made gives an empty value: nothing changes.
              if (value === 'separate' || value === 'chat') {
                useShowCallStore.getState().setMode(value as ShowCall)
              }
            }}
          >
            <ToggleGroupItem value="separate" data-chat-voice-show-separate="">
              {t('components.chatVoice.inChat.separate', 'Separate')}
            </ToggleGroupItem>
            <ToggleGroupItem value="chat" data-chat-voice-show-chat="">
              {t('components.chatVoice.inChat.inTheChat', 'In the chat')}
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {!OFFER_SEPARATE
          ? t(
              'components.chatVoice.inChat.showCallNoteOnly',
              'A call is shown in the chat: what you say, what the voice answers and what the chat answers stand in one list. The lines are saved with this chat on your Orca server, so your other devices show them too. Claude in this chat can read them. People you share the chat with do not see them on the page.'
            )
          : mode === 'chat'
            ? t(
                'components.chatVoice.inChat.showCallNoteChat',
                'Changes at once. The spoken lines stand among the chat’s messages. They are saved with this chat on your Orca server. Claude in this chat can read them. People you share the chat with do not see them on the page.'
              )
            : t(
                'components.chatVoice.inChat.showCallNoteSeparate',
                'Changes at once. The call is shown in its own panel; its lines are saved with this chat on your Orca server.'
              )}
      </p>
      {kept || onServer ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          data-chat-voice-forget=""
          onClick={() => {
            if (!sure) {
              setSure(true)
              return
            }
            setSure(false)
            void deleteSavedCallText().then((result) => setNotDeleted(result.notDeleted.length))
          }}
          onBlur={() => setSure(false)}
        >
          {sure
            ? t('components.chatVoice.inChat.forgetSure', 'Tap again to delete')
            : t('components.chatVoice.inChat.forget', 'Delete the saved call text')}
        </Button>
      ) : null}
      {kept || onServer || notDeleted > 0 ? (
        <p className="text-xs text-muted-foreground" data-chat-voice-forget-note="">
          {t(
            'components.chatVoice.inChat.forgetNote',
            'Deletes the saved call text of the chats this page knows, whichever device made the call: from your Orca server and from this device. If a server cannot delete it, the saved copy stays there and is still shown. Copies kept only in another device’s browser are deleted on that device. What Claude has already read in this chat stays in its conversation.'
          )}
        </p>
      ) : null}
      {notDeleted > 0 ? (
        <p className="text-xs text-destructive" role="status" data-chat-voice-forget-failed="">
          {t(
            'components.chatVoice.inChat.forgetFailed',
            'Deleted on this device. The saved copy of {{count}} chat could not be deleted on its server: it stays there and is still shown.',
            { count: notDeleted }
          )}
        </p>
      ) : null}
    </div>
  )
}
