// Two live level bars, yours and the voice's, so a silent microphone is seen at once.
import { useRef, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useChatVoiceTalkStore } from './chat-voice-button-mode'
import { useChatVoiceStore } from './chat-voice-store'
import { useChatVoiceLevels } from './use-chat-voice-levels'

const HEARD = 0.12
const SILENT_AFTER_MS = 8000

function Bar({
  label,
  fill
}: {
  label: string
  fill: React.RefObject<HTMLSpanElement | null>
}): React.JSX.Element {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
        <span
          ref={fill}
          className="block h-full w-full origin-left rounded-full bg-muted-foreground"
          style={{ transform: 'scaleX(0)' }}
        />
      </span>
    </div>
  )
}

export function ChatVoiceMeters(): React.JSX.Element {
  const t = useTranslate()
  const you = useRef<HTMLSpanElement>(null)
  const voice = useRef<HTMLSpanElement>(null)
  const heardAt = useRef(0)
  const [silent, setSilent] = useState(false)
  // Listen and Done: the microphone is closed on purpose until the owner presses Listen, so silence is not a fault.
  const closed = useChatVoiceTalkStore((s) => s.mode === 'listen-done' && !s.listening)
  const listening = useChatVoiceStore((s) => s.phase === 'live' && !s.muted) && !closed
  useChatVoiceLevels((levels) => {
    if (you.current) {
      you.current.style.transform = `scaleX(${levels.mic})`
    }
    if (voice.current) {
      voice.current.style.transform = `scaleX(${levels.voice})`
    }
    if (!listening || levels.mic > HEARD || heardAt.current === 0) {
      heardAt.current = Date.now()
    }
    // React skips the render while the answer stays the same.
    setSilent(Date.now() - heardAt.current > SILENT_AFTER_MS)
  })
  return (
    <div className="border-b border-border px-3 py-2">
      <div className="grid grid-cols-2 gap-4">
        <Bar label={t('components.chatVoice.you', 'You')} fill={you} />
        <Bar label={t('components.chatVoice.voiceName', 'Voice')} fill={voice} />
      </div>
      {silent ? (
        <p className="pt-1 text-xs text-muted-foreground">
          {t(
            'components.chatVoice.micSilent',
            'Your microphone is silent. Speak, or pick another one with the gear.'
          )}
        </p>
      ) : null}
    </div>
  )
}
