// On the chat's own message a spoken request became (item 358): the voice icon, and what was actually said when the
// request was worded differently. It is the same message, shown once.
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { useTranslate } from '@/i18n/use-translate'
import { useVoiceJoin } from './chat-voice-in-chat-store'
import { VoiceIcon } from './ChatVoiceInChatRow'

export function ChatVoiceSentTag({
  messageId,
  spoken
}: {
  messageId: string
  /** The chat's own record says so, on every device; the joined line adds what was said word for word. */
  spoken?: true
}): React.JSX.Element | null {
  const t = useTranslate()
  const join = useVoiceJoin(messageId)
  const [open, setOpen] = useState(false)
  if (!join && !spoken) {
    return null
  }
  return (
    <div data-chat-voice-sent="" className="flex min-w-0 max-w-full flex-col items-end gap-0.5">
      <Badge variant="chatSender">
        <VoiceIcon label={t('components.chatVoice.inChat.sentByVoice', 'Sent by voice')} />
        <span className="min-w-0 truncate">
          {t('components.chatVoice.inChat.byVoice', 'By voice')}
        </span>
        {join?.said ? (
          <>
            <span aria-hidden>·</span>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((on) => !on)}
              className="min-w-0 cursor-pointer truncate underline-offset-2 hover:text-chat-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t('components.chatVoice.inChat.youSaid', 'You said')}
            </button>
          </>
        ) : null}
      </Badge>
      {open && join?.said ? (
        <p className="max-w-full text-xs break-words text-chat-foreground-faint">{join.said}</p>
      ) : null}
    </div>
  )
}
