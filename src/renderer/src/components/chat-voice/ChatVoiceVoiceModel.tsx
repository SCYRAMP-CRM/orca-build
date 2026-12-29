// The gear's "Voice model": Haiku (standard), Sonnet or Opus. It follows what the service says now speaks.
import { useTranslate } from '@/i18n/use-translate'
import {
  VOICE_MODEL_FAMILIES,
  chooseVoiceModel,
  useVoiceModelStore,
  type VoiceModelFamily
} from './chat-voice-voice-model'
import { sendChatVoiceMessage, useChatVoiceStore } from './chat-voice-store'

export function ChatVoiceVoiceModel(): React.JSX.Element {
  const t = useTranslate()
  const model = useVoiceModelStore((s) => s.model)
  const applies = useVoiceModelStore((s) => s.applies)
  const live = useChatVoiceStore((s) => s.phase === 'live')
  const names: Record<VoiceModelFamily, string> = {
    haiku: t('components.chatVoice.settings.voiceModelHaiku', 'Haiku (standard)'),
    sonnet: t('components.chatVoice.settings.voiceModelSonnet', 'Sonnet'),
    opus: t('components.chatVoice.settings.voiceModelOpus', 'Opus')
  }
  return (
    <div className="flex flex-col gap-1" data-chat-voice-model="">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="text-sm">
          {t('components.chatVoice.settings.voiceModel', 'Voice model')}
        </span>
        <div
          role="radiogroup"
          aria-label={t('components.chatVoice.settings.voiceModel', 'Voice model')}
          className="flex gap-1"
        >
          {VOICE_MODEL_FAMILIES.map((family) => (
            <button
              key={family}
              type="button"
              role="radio"
              aria-checked={family === model}
              data-chat-voice-model-choice={family}
              className="rounded-md border px-2.5 py-1 text-sm aria-checked:border-foreground aria-checked:font-medium"
              onClick={() => chooseVoiceModel(family, live ? sendChatVoiceMessage : null)}
            >
              {names[family]}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {applies === 'next reply' && live
          ? t(
              'components.chatVoice.settings.voiceModelNextReply',
              'A new voice model speaks from your next reply.'
            )
          : t(
              'components.chatVoice.settings.voiceModelNextCall',
              'A new voice model speaks from your next call.'
            )}
      </p>
    </div>
  )
}
