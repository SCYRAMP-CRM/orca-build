// The call inside the chat (item 358): a slim bar on top of the message box instead of the panel. State, Mute, Stop talking, End;
// what cannot wait (a spoken yes to take back, a waiting question, an error, Paused, Listen and Done's Listen button); and "More"
// for everything else the panel holds. Typing and sending go on as usual.
import { useContext, useEffect, useRef, useState } from 'react'
import { Ellipsis, Mic, MicOff, PhoneOff, Play, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { ChatVoiceOrbShape } from '../ChatVoiceOrbShape'
import { ChatVoiceTalkButton } from '../ChatVoiceTalkButton'
import { chatVoiceClock, useSecondsNow } from '../ChatVoiceTasks'
import { useChatVoiceTalkStore } from '../chat-voice-button-mode'
import { ChatVoiceComposerContext } from '../chat-voice-composer-chat'
import { chatVoiceStatusLabel, useChatVoiceStatus } from '../chat-voice-status'
import { ChatVoiceError } from '../ChatVoiceError'
import { chatVoiceKey, useChatVoiceStore } from '../chat-voice-store'
import { useChatVoiceLevels } from '../use-chat-voice-levels'
import { ChatVoiceCallMore } from './ChatVoiceCallMore'
import { useCallBarsStore } from './chat-voice-in-chat-store'
import { useCallBarHere } from './use-call-bar-here'

const getCallVoiceState = () => useChatVoiceStore.getState()

/** Five small bars that follow the loudness of the voice speaking, or of the microphone: the level, so a silent microphone is seen. */
function Levels({ speaking }: { speaking: boolean }): React.JSX.Element {
  const bars = useRef<(HTMLSpanElement | null)[]>([])
  useChatVoiceLevels(({ mic, voice }) => {
    const level = speaking ? voice : mic
    bars.current.forEach((bar, index) => {
      if (bar) {
        const reach = Math.min(1, Math.max(0.15, level * 1.6 - index * 0.12))
        bar.style.transform = `scaleY(${reach})`
      }
    })
  })
  return (
    <span aria-hidden className="flex h-4 items-center gap-0.5 max-sm:hidden">
      {[0, 1, 2, 3, 4].map((index) => (
        <span
          key={index}
          ref={(node) => {
            bars.current[index] = node
          }}
          className="h-full w-0.5 origin-center rounded-full bg-muted-foreground"
          style={{ transform: 'scaleY(0.15)' }}
        />
      ))}
    </span>
  )
}

export function ChatVoiceCallBar(): React.JSX.Element | null {
  const t = useTranslate()
  const chat = useContext(ChatVoiceComposerContext)
  const here = useCallBarHere()
  const key = chat ? chatVoiceKey(chat) : ''
  useEffect(() => {
    if (!here) {
      return undefined
    }
    useCallBarsStore.getState().show(key)
    return () => useCallBarsStore.getState().hide(key)
  }, [here, key])
  const status = useChatVoiceStatus()
  const phase = useChatVoiceStore((s) => s.phase)
  const muted = useChatVoiceStore((s) => s.muted)
  const paused = useChatVoiceStore((s) => s.paused)
  const notice = useChatVoiceStore((s) => s.notice)
  const startedAt = useChatVoiceStore((s) => s.startedAt)
  const callChat = useChatVoiceStore((s) => s.chat)
  const cancel = useChatVoiceStore((s) => s.panel?.cancel ?? false)
  const asked = useChatVoiceStore((s) => s.panel?.asked ?? null)
  const waiting = useChatVoiceStore((s) => s.waiting)
  const buttonMode = useChatVoiceTalkStore((s) => s.mode === 'listen-done')
  const modeKnown = useChatVoiceTalkStore((s) => s.modeKnown)
  const now = useSecondsNow()
  const [more, setMore] = useState(false)
  if (!here || !chat) {
    return null
  }
  const label = chatVoiceStatusLabel(status, t)
  const live = phase === 'live'
  const speaking = status === 'speaking'
  const iconButton = 'max-sm:w-8 max-sm:px-0 pointer-coarse:h-11 pointer-coarse:min-w-11'
  return (
    <div className="mx-auto w-full max-w-(--chat-content-max-width) px-3 pt-2 sm:px-4">
      <div
        data-chat-voice-bar=""
        data-chat-voice-status={status}
        role="group"
        aria-label={t('components.chatVoice.inChat.bar.label', 'Voice call')}
        className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-border bg-card px-2 py-1.5 text-sm text-card-foreground"
      >
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <ChatVoiceOrbShape status={status} className="size-7 sm:size-8" />
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="min-w-0 truncate font-medium" role="status">
              {label}
            </span>
            {live ? <Levels speaking={speaking} /> : null}
            {phase === 'ended' ? null : (
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums max-sm:hidden">
                {chatVoiceClock(now - startedAt / 1000)}
              </span>
            )}
          </div>
          {phase === 'ended' ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => callChat && void getCallVoiceState().start(callChat, { again: true })}
            >
              {t('components.chatVoice.again', 'Start again')}
            </Button>
          ) : live ? (
            <>
              {buttonMode ? null : (
                <Button
                  type="button"
                  variant={muted ? 'secondary' : 'outline'}
                  size="sm"
                  aria-pressed={muted}
                  aria-label={
                    muted
                      ? t('components.chatVoice.unmute', 'Unmute')
                      : t('components.chatVoice.mute', 'Mute')
                  }
                  data-chat-voice-mute=""
                  className={cn(iconButton)}
                  onClick={() => getCallVoiceState().toggleMuted()}
                >
                  {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
                  <span className="max-sm:hidden">
                    {muted
                      ? t('components.chatVoice.unmute', 'Unmute')
                      : t('components.chatVoice.mute', 'Mute')}
                  </span>
                </Button>
              )}
              <Button
                type="button"
                variant={speaking ? 'secondary' : 'outline'}
                size="sm"
                disabled={paused}
                aria-label={t('components.chatVoice.stopTalking', 'Stop talking')}
                data-chat-voice-stop=""
                className={cn(iconButton)}
                onClick={() => getCallVoiceState().stopTalking()}
              >
                <Square className="size-3.5 fill-current" />
                <span className="max-sm:hidden">
                  {t('components.chatVoice.stopTalking', 'Stop talking')}
                </span>
              </Button>
              <Popover open={more} onOpenChange={setMore}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant={more ? 'secondary' : 'outline'}
                    size="icon-sm"
                    aria-label={t('components.chatVoice.inChat.bar.more', 'More call controls')}
                    data-chat-voice-more=""
                    className={cn(iconButton)}
                  >
                    <Ellipsis className="size-4" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  side="top"
                  className="flex max-h-[min(70dvh,32rem)] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden p-0"
                >
                  <ChatVoiceCallMore />
                </PopoverContent>
              </Popover>
            </>
          ) : null}
          <Button
            type="button"
            variant="destructive"
            size="sm"
            data-chat-voice-end=""
            aria-label={
              phase === 'ended'
                ? t('components.chatVoice.close', 'Close')
                : t('components.chatVoice.end', 'End call')
            }
            className={cn(iconButton)}
            onClick={() => getCallVoiceState().end()}
          >
            <PhoneOff className="size-4" />
            <span className="max-sm:hidden">
              {phase === 'ended'
                ? t('components.chatVoice.close', 'Close')
                : t('components.chatVoice.end', 'End call')}
            </span>
          </Button>
        </div>
        {notice ? <p className="px-1 text-sm break-words text-destructive">{notice}</p> : null}
        <ChatVoiceError />
        {paused && live ? (
          <div data-chat-voice-paused="" className="flex items-center justify-between gap-2 px-1">
            <span className="min-w-0 text-xs text-muted-foreground">
              {t(
                'components.chatVoice.pausedEmpty',
                'Paused. Say "resume listening" or tap Resume.'
              )}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={() => getCallVoiceState().setPaused(false)}
            >
              <Play className="size-3 fill-current" />
              {t('components.chatVoice.resume', 'Resume')}
            </Button>
          </div>
        ) : null}
        {cancel || asked || waiting > 0 ? (
          <div
            data-chat-voice-waiting=""
            className="flex flex-col gap-1 rounded-lg bg-muted px-2 py-1.5"
          >
            <p className="max-h-20 overflow-y-auto scrollbar-sleek text-sm break-words">
              {asked ??
                (cancel
                  ? t('components.chatVoice.yesHeard', 'Your yes was heard.')
                  : t(
                      'components.chatVoice.inChat.bar.answerAbove',
                      'The chat is waiting for your answer. Answer it above.'
                    ))}
            </p>
            {cancel ? (
              <Button
                type="button"
                variant="destructive"
                size="xs"
                className="self-end"
                onClick={() => getCallVoiceState().cancelApproval()}
              >
                {t('components.chatVoice.cancelYes', 'Cancel that yes')}
              </Button>
            ) : null}
          </div>
        ) : null}
        {live && modeKnown && buttonMode ? <ChatVoiceTalkButton /> : null}
      </div>
    </div>
  )
}
