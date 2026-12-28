// The talk button in a chat's message box. It starts a call with that chat's own session.
import { useContext } from 'react'
import { Phone, PhoneOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { chatVoiceChatOf, ChatVoiceComposerContext } from './chat-voice-composer-chat'
import { useChatVoiceAvailable } from './chat-voice-service'
import { chatVoiceKey, useChatVoiceStore } from './chat-voice-store'

export function ChatVoiceButton({
  disabled
}: {
  /** Dictation is recording: one microphone, so the call waits. */
  disabled: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const chat = useContext(ChatVoiceComposerContext)
  const available = useChatVoiceAvailable()
  const key = chat ? chatVoiceKey(chat) : ''
  const call = useChatVoiceStore((s) =>
    s.chat && (s.phase === 'connecting' || s.phase === 'live')
      ? chatVoiceKey(s.chat) === key
        ? 'here'
        : 'elsewhere'
      : 'none'
  )
  if (!chat || !available) {
    return null
  }
  const here = call === 'here'
  const Icon = here ? PhoneOff : Phone
  const caption = here
    ? t('components.chatVoice.end', 'End call')
    : t('components.chatVoice.talk', 'Call')
  const label =
    disabled && !here
      ? t('components.chatVoice.afterDictation', 'Finish dictation to call')
      : here
        ? t('components.chatVoice.endCall', 'End the voice call')
        : call === 'elsewhere'
          ? t('components.chatVoice.moveHere', 'Move the voice call to this chat')
          : t('components.chatVoice.talkHere', 'Call this chat')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* A disabled button gets no pointer events, so the wrapper carries the hover. */}
        <span className="relative inline-flex">
          <Button
            type="button"
            variant={here ? 'secondary' : 'outline'}
            size="toolbar"
            aria-label={label}
            aria-pressed={here}
            data-chat-voice-button=""
            disabled={disabled && !here}
            onClick={(event) => {
              if (event.detail > 1) {
                return
              }
              const voice = useChatVoiceStore.getState()
              if (here) {
                voice.end()
              } else {
                void voice.start(chatVoiceChatOf(chat))
              }
            }}
            className="min-w-8 pointer-coarse:h-11 pointer-coarse:min-w-11"
          >
            <Icon className="size-4" />
            <span data-composer-label="">{caption}</span>
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
