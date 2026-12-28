// The call mode (item 350): Normal (hands-free) or Listen and Done (every turn opened with Listen and closed with Done).
// A switch in the open call panel, changed during the call without reconnecting. Shown only when the voice service can switch.
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useTranslate } from '@/i18n/use-translate'
import { isChatVoiceMode } from './chat-voice-mic'
import { useChatVoiceTalkStore } from './chat-voice-button-mode'
import { useChatVoiceStore } from './chat-voice-store'

export function ChatVoiceModeSwitch(): React.JSX.Element | null {
  const t = useTranslate()
  const live = useChatVoiceStore((s) => s.phase === 'live')
  const mode = useChatVoiceTalkStore((s) => s.mode)
  const known = useChatVoiceTalkStore((s) => s.modeKnown)
  if (!live || !known) {
    return null
  }
  return (
    <div data-chat-voice-mode="" className="flex w-full max-w-sm flex-col gap-1">
      <ToggleGroup
        type="single"
        variant="segmented-card"
        value={mode}
        aria-label={t('components.chatVoice.mode.label', 'Call mode')}
        onValueChange={(value) => {
          // A tap on the mode already chosen gives an empty value: nothing changes.
          if (isChatVoiceMode(value)) {
            useChatVoiceStore.getState().setMode(value)
          }
        }}
      >
        <ToggleGroupItem value="normal" data-chat-voice-mode-normal="" className="h-10">
          {t('components.chatVoice.mode.normal', 'Normal')}
        </ToggleGroupItem>
        <ToggleGroupItem value="listen-done" data-chat-voice-mode-listen-done="" className="h-10">
          {t('components.chatVoice.mode.listenDone', 'Listen and Done')}
        </ToggleGroupItem>
      </ToggleGroup>
      {mode === 'listen-done' ? (
        <p className="text-center text-xs text-muted-foreground">
          {t(
            'components.chatVoice.mode.listenDoneNote',
            'The microphone is closed until you press Listen, so spoken commands cannot be heard.'
          )}
        </p>
      ) : null}
    </div>
  )
}
