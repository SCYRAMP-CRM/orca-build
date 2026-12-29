// What is wrong in a call, what happens next, and the long work that is not an error.
import { TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useChatVoiceStore } from './chat-voice-store'

export function ChatVoiceError(): React.JSX.Element | null {
  const t = useTranslate()
  const live = useChatVoiceStore((s) => s.phase === 'live')
  const error = useChatVoiceStore((s) => s.panel?.error ?? null)
  const work = useChatVoiceStore((s) => s.panel?.work ?? null)
  if (!live) {
    return null
  }
  if (!error) {
    return work ? (
      <p role="status" className="px-3 py-1 text-sm break-words text-muted-foreground">
        {t('components.chatVoice.workingWith', 'Working: {{work}}', { work })}
      </p>
    ) : null
  }
  const next =
    error.next === 'carries_on'
      ? t('components.chatVoice.error.carriesOn', 'The call carries on.')
      : error.next === 'needs_you'
        ? t('components.chatVoice.error.needsYou', 'Needs you.')
        : t('components.chatVoice.error.stopped', 'Stopped trying.')
  return (
    <div
      role="alert"
      data-chat-voice-error={error.code}
      className="flex shrink-0 items-center gap-2 rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <TriangleAlert className="size-4 shrink-0" />
      <p className="min-w-0 flex-1 break-words">
        {error.say} {next}
      </p>
      {error.retry ? (
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => useChatVoiceStore.getState().tryAgain()}
        >
          {t('components.chatVoice.error.tryAgain', 'Try again')}
        </Button>
      ) : null}
    </div>
  )
}
