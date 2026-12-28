// "Only your words" on the call screen: one switch, in Normal and in Listen and Done, changed during the call and remembered.
// What it has to say (nothing was sent, it could not run) stands under it, so the screen holds nothing else about it.
import { Switch } from '@/components/ui/switch'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useChatVoiceTalkStore } from './chat-voice-button-mode'
import { useOnlyYouStore, type OnlyYou } from './chat-voice-own-voice'
import { useChatVoiceStore } from './chat-voice-store'

export function ChatVoiceOnlyYou(): React.JSX.Element | null {
  const t = useTranslate()
  const live = useChatVoiceStore((s) => s.phase === 'live')
  const normal = useChatVoiceTalkStore((s) => s.mode === 'normal')
  const wanted = useChatVoiceStore((s) => s.settings.ownVoice === 'on')
  const state = useOnlyYouStore()
  if (!live || !state.known) {
    return null
  }
  const note = noteOf(state, normal, wanted, t)
  return (
    <div data-chat-voice-only-you="" className="flex w-full max-w-sm flex-col gap-1">
      <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 px-1 text-sm">
        {t('components.chatVoice.onlyYou.title', 'Only your words')}
        <Switch
          checked={state.asked ?? state.on}
          pending={state.asked === null ? undefined : 'saving'}
          onCheckedChange={(on) => useChatVoiceStore.getState().setOnlyYou(on)}
        />
      </label>
      {note ? (
        <p
          role="status"
          className={cn(
            'text-center text-xs',
            note.strong ? 'text-foreground' : 'text-muted-foreground'
          )}
        >
          {note.text}
        </p>
      ) : null}
    </div>
  )
}

function noteOf(
  state: OnlyYou,
  normal: boolean,
  wanted: boolean,
  t: ReturnType<typeof useTranslate>
): { text: string; strong: boolean } | null {
  const strong = (text: string) => ({ text, strong: true })
  if (state.nobody) {
    return strong(
      t(
        'components.chatVoice.onlyYou.nobody',
        'Your voice was not heard in that turn, so nothing was sent. If you did speak, record your voice again in settings.'
      )
    )
  }
  if (state.unread) {
    return strong(
      t(
        'components.chatVoice.onlyYou.unread',
        'You were heard, but some of it gave no words. Check what was sent.'
      )
    )
  }
  if (state.failed) {
    return strong(
      t('components.chatVoice.onlyYou.failed', 'It did not work in that turn: everyone was heard.')
    )
  }
  if (!state.on && state.why && state.why !== 'no_sample') {
    return strong(
      t('components.chatVoice.onlyYou.off', 'It could not start here: everyone is heard.')
    )
  }
  if (state.why === 'no_sample' && wanted && state.asked === null) {
    return strong(
      t(
        'components.chatVoice.onlyYou.otherMicrophone',
        'Everyone is heard: there is no recording of you on this microphone yet. Turn this on to make one.'
      )
    )
  }
  return state.on && normal
    ? {
        text: t(
          'components.chatVoice.onlyYou.normal',
          'Works with Listen for now. Hands-free follows.'
        ),
        strong: false
      }
    : null
}
