// One spoken line in the chat's own message list (item 358): what the owner said as their bubble, what the voice said as
// plain text, both with the small voice icon; typed messages have none.
import { AudioLines } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { NativeChatMessageTimestamp } from '../../native-chat/messages/rows/NativeChatMessageTimestamp'
import { NativeChatUserBubble } from '../../native-chat/messages/rows/NativeChatUserBubble'
import { chatVoiceClock } from '../ChatVoiceTasks'
import type { VoiceRow } from './chat-voice-in-chat-lines'

export function VoiceIcon({ label }: { label: string }): React.JSX.Element {
  return (
    <AudioLines
      role="img"
      aria-label={label}
      data-chat-voice-icon=""
      className="size-3.5 shrink-0 text-chat-foreground-faint"
    />
  )
}

export function ChatVoiceInChatRow({ row }: { row: VoiceRow }): React.JSX.Element {
  const t = useTranslate()
  if (row.kind === 'you') {
    return (
      <div data-chat-voice-row="you" className="flex flex-col items-end gap-0.5">
        <NativeChatUserBubble className="select-text break-words">{row.text}</NativeChatUserBubble>
        <div className="flex items-center gap-1">
          <VoiceIcon label={t('components.chatVoice.inChat.saidByVoice', 'Said by voice')} />
          <NativeChatMessageTimestamp timestamp={row.at} />
        </div>
      </div>
    )
  }
  if (row.kind === 'voice' && row.summary) {
    // The short spoken telling of the answer just above: drawn under it, set in by a rule, so it reads as that answer's summary.
    return (
      <div
        data-chat-voice-row="voice"
        data-chat-voice-summary=""
        className="ml-1 flex flex-col gap-0.5 border-l-2 border-chat-user-border pl-3 text-sm break-words text-chat-foreground"
      >
        <span className="flex items-center gap-1.5 text-xs text-chat-foreground-faint">
          <VoiceIcon label={t('components.chatVoice.inChat.voiceSaid', 'The voice said')} />
          {t('components.chatVoice.inChat.spokenSummary', 'Spoken summary of the answer above')}
        </span>
        <span className="min-w-0 select-text">{row.text}</span>
      </div>
    )
  }
  if (row.kind === 'voice') {
    return (
      <p
        data-chat-voice-row="voice"
        className="flex items-start gap-2 text-sm break-words text-chat-foreground"
      >
        <span className="mt-0.5">
          <VoiceIcon label={t('components.chatVoice.inChat.voiceSaid', 'The voice said')} />
        </span>
        <span className="min-w-0 select-text">{row.text}</span>
      </p>
    )
  }
  if (row.kind === 'ended') {
    return (
      <p data-chat-voice-row="ended" className="text-center text-xs text-chat-foreground-faint">
        {t('components.chatVoice.inChat.callEnded', 'Call ended · {{time}}', {
          time: chatVoiceClock(row.seconds)
        })}
      </p>
    )
  }
  return (
    <p
      data-chat-voice-row="note"
      className="text-center text-xs break-words text-chat-foreground-faint"
    >
      {row.text}
    </p>
  )
}
