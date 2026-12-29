// "More" on the call bar (item 358): what the panel holds besides the bar's own buttons. Pause, the call mode, Only your words, the
// Listen button in Normal, the work handed down, and the settings (with the recording for Only your words).
import { useState } from 'react'
import { ArrowLeft, Pause, Play, Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { ChatVoiceModeSwitch } from '../ChatVoiceModeSwitch'
import { ChatVoiceOnlyYou } from '../ChatVoiceOnlyYou'
import { ChatVoiceOwnVoice } from '../ChatVoiceOwnVoice'
import { ChatVoiceSettings } from '../ChatVoiceSettings'
import { ChatVoiceTalkButton } from '../ChatVoiceTalkButton'
import { ChatVoiceTasks } from '../ChatVoiceTasks'
import { useChatVoiceTalkStore } from '../chat-voice-button-mode'
import { useOnlyYouStore } from '../chat-voice-own-voice'
import { useChatVoiceStore } from '../chat-voice-store'

export function ChatVoiceCallMore(): React.JSX.Element {
  const t = useTranslate()
  const [settings, setSettings] = useState(false)
  const paused = useChatVoiceStore((s) => s.paused)
  const live = useChatVoiceStore((s) => s.phase === 'live')
  const tasks = useChatVoiceStore((s) => s.panel?.tasks)
  const recording = useOnlyYouStore((s) => s.recording && live)
  const buttonMode = useChatVoiceTalkStore((s) => s.mode === 'listen-done')
  if (recording) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek">
        <ChatVoiceOwnVoice />
      </div>
    )
  }
  if (settings) {
    return (
      <>
        <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-1.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('components.chatVoice.inChat.bar.back', 'Back to the call controls')}
            onClick={() => setSettings(false)}
          >
            <ArrowLeft className="size-4" />
          </Button>
          <span className="text-sm font-medium">
            {t('components.chatVoice.settings.title', 'Voice settings')}
          </span>
        </div>
        <ChatVoiceSettings />
      </>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto scrollbar-sleek p-2">
      <Button
        type="button"
        variant={paused ? 'secondary' : 'outline'}
        aria-pressed={paused}
        data-chat-voice-pause=""
        className="h-10 justify-start"
        onClick={() => useChatVoiceStore.getState().setPaused(!paused)}
      >
        {paused ? <Play className="size-4 fill-current" /> : <Pause className="size-4" />}
        {paused
          ? t('components.chatVoice.resume', 'Resume')
          : t('components.chatVoice.pause', 'Pause')}
      </Button>
      <ChatVoiceModeSwitch />
      <ChatVoiceOnlyYou />
      {buttonMode ? null : <ChatVoiceTalkButton />}
      <ChatVoiceTasks tasks={tasks ?? []} />
      <Button
        type="button"
        variant="outline"
        className="h-10 justify-start"
        data-chat-voice-gear=""
        onClick={() => setSettings(true)}
      >
        <Settings className="size-4" />
        {t('components.chatVoice.settings.title', 'Voice settings')}
      </Button>
    </div>
  )
}
