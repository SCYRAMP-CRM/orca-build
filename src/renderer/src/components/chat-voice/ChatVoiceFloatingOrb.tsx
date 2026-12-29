// The call while the panel is closed: a small orb at the top. A tap opens the panel. Beside it
// only what cannot wait: stop the voice, take back a spoken yes, answer a request.
import { Play, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { ChatVoiceOrbShape } from './ChatVoiceOrbShape'
import { ChatVoiceTalkButton } from './ChatVoiceTalkButton'
import { ChatVoiceError } from './ChatVoiceError'
import { chatVoiceStatusLabel, useChatVoiceStatus } from './chat-voice-status'
import { useChatVoiceStore } from './chat-voice-store'

const PILL =
  'pointer-events-auto flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-full border border-border bg-popover px-3 py-1 text-sm text-popover-foreground shadow-md'

export function ChatVoiceFloatingOrb(): React.JSX.Element {
  const t = useTranslate()
  const status = useChatVoiceStatus()
  const notice = useChatVoiceStore((s) => s.notice)
  const cancel = useChatVoiceStore((s) => s.panel?.cancel ?? false)
  const asked = useChatVoiceStore((s) => s.panel?.asked ?? null)
  const waiting = useChatVoiceStore((s) => s.waiting)
  const paused = status === 'paused' || status === 'pausedMuted'
  const chat = useChatVoiceStore((s) => s.chat)
  const open = useChatVoiceStore((s) => s.setPanelOpen)
  const label = chatVoiceStatusLabel(status, t)
  return (
    <div className="pointer-events-none fixed inset-x-0 top-12 z-[60] flex flex-col items-center gap-1.5">
      <div className="relative flex justify-center">
        <button
          type="button"
          data-chat-voice-float=""
          aria-label={t(
            'components.chatVoice.openPanel',
            'Voice: {{status}}. Open the voice panel',
            {
              status: label
            }
          )}
          onClick={() => open(true)}
          className="pointer-events-auto flex size-14 cursor-pointer items-center justify-center rounded-full border border-border bg-popover shadow-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <ChatVoiceOrbShape status={status} className="size-12" />
        </button>
        {status === 'speaking' ? (
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            aria-label={t('components.chatVoice.stopTalking', 'Stop talking')}
            title={t('components.chatVoice.stopTalking', 'Stop talking')}
            data-chat-voice-stop=""
            onClick={() => useChatVoiceStore.getState().stopTalking()}
            className="pointer-events-auto absolute top-1/2 left-full ml-2 -translate-y-1/2 rounded-full border border-border shadow-md"
          >
            <Square className="size-3.5 fill-current" />
          </Button>
        ) : null}
      </div>
      <ChatVoiceTalkButton compact />
      <div className="pointer-events-auto max-w-[min(28rem,calc(100vw-1.5rem))] rounded-lg bg-popover empty:hidden">
        <ChatVoiceError />
      </div>
      {notice ? (
        <div className={PILL}>
          <span className="min-w-0 truncate">{notice}</span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => chat && void useChatVoiceStore.getState().start(chat, { again: true })}
          >
            {t('components.chatVoice.again', 'Start again')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => useChatVoiceStore.getState().end()}
          >
            {t('components.chatVoice.close', 'Close')}
          </Button>
        </div>
      ) : paused ? (
        <div data-chat-voice-paused="" className={PILL}>
          <span className="min-w-0 truncate">{label}</span>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            data-chat-voice-resume=""
            onClick={() => useChatVoiceStore.getState().setPaused(false)}
          >
            <Play className="size-3 fill-current" />
            {t('components.chatVoice.resume', 'Resume')}
          </Button>
        </div>
      ) : cancel ? (
        <Button
          type="button"
          variant="destructive"
          size="sm"
          className="pointer-events-auto rounded-full shadow-md"
          onClick={() => useChatVoiceStore.getState().cancelApproval()}
        >
          {t('components.chatVoice.cancelYes', 'Cancel that yes')}
        </Button>
      ) : asked || waiting > 0 ? (
        <button type="button" className={`${PILL} cursor-pointer`} onClick={() => open(true)}>
          {asked
            ? t('components.chatVoice.askingYou', 'Waiting for your yes or no')
            : t('components.chatVoice.needsYou', 'The chat needs your answer')}
        </button>
      ) : status === 'muted' || status === 'connecting' ? (
        <span className={PILL}>{label}</span>
      ) : null}
    </div>
  )
}
