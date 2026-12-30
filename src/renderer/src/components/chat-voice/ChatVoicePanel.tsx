// The panel that drops from the top when the orb is tapped: what the voice is doing, what it was
// asked to do, what was said, and Mute, Stop talking and End.
import { useEffect, useRef, useState } from 'react'
import { ChevronUp, Mic, MicOff, Pause, PhoneOff, Play, Settings, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store'
import { ChatVoiceMeters } from './ChatVoiceMeters'
import { ChatVoiceModeSwitch } from './ChatVoiceModeSwitch'
import { ChatVoiceOrbShape } from './ChatVoiceOrbShape'
import { useChatVoiceTalkStore } from './chat-voice-button-mode'
import { ChatVoiceOnlyYou } from './ChatVoiceOnlyYou'
import { ChatVoiceOwnVoice } from './ChatVoiceOwnVoice'
import { ChatVoiceSettings } from './ChatVoiceSettings'
import { ChatVoiceTalkButton } from './ChatVoiceTalkButton'
import { chatVoiceClock, ChatVoiceTasks, useSecondsNow } from './ChatVoiceTasks'
import { ChatVoiceTranscript } from './ChatVoiceTranscript'
import type { ChatVoiceChat } from './chat-voice-commands'
import type { ChatVoiceTurn } from './chat-voice-memory'
import { useOnlyYouStore } from './chat-voice-own-voice'
import { chatVoiceStatusLabel, useChatVoiceStatus } from './chat-voice-status'
import { ChatVoiceError } from './ChatVoiceError'
import { chatVoiceKey, useChatVoiceStore } from './chat-voice-store'

const NO_TURNS: ChatVoiceTurn[] = []

function showChat(chat: ChatVoiceChat): void {
  useChatVoiceStore.getState().setPanelOpen(false)
  if (!chat.worktreeId) {
    return
  }
  activateAndRevealWorktree(chat.worktreeId)
  if (chat.tabId) {
    useAppStore.getState().activateTab(chat.tabId, { worktreeId: chat.worktreeId })
  }
}

/** The one thing that waits on you, in the words the voice used. */
function Waiting({ chat }: { chat: ChatVoiceChat }): React.JSX.Element | null {
  const t = useTranslate()
  const asked = useChatVoiceStore((s) => s.panel?.asked ?? null)
  const cancel = useChatVoiceStore((s) => s.panel?.cancel ?? false)
  const waiting = useChatVoiceStore((s) => s.waiting)
  if (!asked && !cancel && waiting === 0) {
    return null
  }
  return (
    <div data-chat-voice-waiting="" className="shrink-0 border-t border-border bg-muted px-3 py-2">
      <p className="max-h-24 overflow-y-auto scrollbar-sleek text-sm break-words">
        {asked ??
          (cancel
            ? t('components.chatVoice.yesHeard', 'Your yes was heard.')
            : t(
                'components.chatVoice.answerInChat',
                'The chat is waiting for your answer. Tap it there.'
              ))}
      </p>
      <div className="flex justify-end gap-2 pt-1">
        {cancel ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => useChatVoiceStore.getState().cancelApproval()}
          >
            {t('components.chatVoice.cancelYes', 'Cancel that yes')}
          </Button>
        ) : null}
        <Button type="button" variant="outline" size="sm" onClick={() => showChat(chat)}>
          {t('components.chatVoice.showInChat', 'Show in chat')}
        </Button>
      </div>
    </div>
  )
}

function Controls({ chat }: { chat: ChatVoiceChat }): React.JSX.Element {
  const t = useTranslate()
  const ended = useChatVoiceStore((s) => s.phase === 'ended')
  const muted = useChatVoiceStore((s) => s.muted)
  const paused = useChatVoiceStore((s) => s.paused)
  const buttonMode = useChatVoiceTalkStore((s) => s.mode === 'listen-done')
  const speaking = useChatVoiceStore((s) => s.panel?.status === 'speaking')
  const tall = 'h-11 px-2 min-w-0'
  if (ended) {
    return (
      <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-border p-2">
        <Button
          type="button"
          variant="secondary"
          className={tall}
          onClick={() => void useChatVoiceStore.getState().start(chat, { again: true })}
        >
          {t('components.chatVoice.again', 'Start again')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className={tall}
          onClick={() => useChatVoiceStore.getState().end()}
        >
          {t('components.chatVoice.close', 'Close')}
        </Button>
      </div>
    )
  }
  return (
    <div
      className={cn(
        'grid shrink-0 grid-cols-2 gap-2 border-t border-border p-2',
        buttonMode ? 'sm:grid-cols-[1fr_1.4fr_1fr]' : 'sm:grid-cols-[1fr_1fr_1.4fr_1fr]'
      )}
    >
      {buttonMode ? null : (
        <Button
          type="button"
          variant={muted ? 'secondary' : 'outline'}
          aria-pressed={muted}
          data-chat-voice-mute=""
          className={tall}
          onClick={() => useChatVoiceStore.getState().toggleMuted()}
        >
          {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
          {muted
            ? t('components.chatVoice.unmute', 'Unmute')
            : t('components.chatVoice.mute', 'Mute')}
        </Button>
      )}
      <Button
        type="button"
        variant={paused ? 'secondary' : 'outline'}
        aria-pressed={paused}
        data-chat-voice-pause=""
        className={tall}
        onClick={() => useChatVoiceStore.getState().setPaused(!paused)}
      >
        {paused ? <Play className="size-4 fill-current" /> : <Pause className="size-4" />}
        {paused
          ? t('components.chatVoice.resume', 'Resume')
          : t('components.chatVoice.pause', 'Pause')}
      </Button>
      <Button
        type="button"
        variant={speaking ? 'secondary' : 'outline'}
        disabled={paused}
        data-chat-voice-stop=""
        className={tall}
        onClick={() => useChatVoiceStore.getState().stopTalking()}
      >
        <Square className="size-3.5 fill-current" />
        <span className="truncate">{t('components.chatVoice.stopTalking', 'Stop talking')}</span>
      </Button>
      <Button
        type="button"
        variant="destructive"
        data-chat-voice-end=""
        className={tall}
        onClick={() => useChatVoiceStore.getState().end()}
      >
        <PhoneOff className="size-4" />
        {t('components.chatVoice.end', 'End call')}
      </Button>
    </div>
  )
}

export function ChatVoicePanel({ chat }: { chat: ChatVoiceChat }): React.JSX.Element {
  const t = useTranslate()
  const panel = useRef<HTMLElement>(null)
  const [settings, setSettings] = useState(false)
  const status = useChatVoiceStatus()
  const phase = useChatVoiceStore((s) => s.phase)
  const buttonMode = useChatVoiceTalkStore((s) => s.mode === 'listen-done')
  const recording = useOnlyYouStore((s) => s.recording && phase === 'live')
  const notice = useChatVoiceStore((s) => s.notice)
  const startedAt = useChatVoiceStore((s) => s.startedAt)
  const model = useChatVoiceStore((s) => s.model)
  const tasks = useChatVoiceStore((s) => s.panel?.tasks)
  const turns = useChatVoiceStore((s) => s.history[chatVoiceKey(chat)] ?? NO_TURNS)
  const now = useSecondsNow()
  const close = () => useChatVoiceStore.getState().setPanelOpen(false)
  useEffect(() => panel.current?.focus(), [])
  return (
    <div className="pointer-events-none fixed inset-x-0 top-10 z-[65] flex justify-center px-2">
      <section
        ref={panel}
        role="dialog"
        aria-label={t('components.chatVoice.panel', 'Voice')}
        tabIndex={-1}
        data-chat-voice-panel=""
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            close()
          }
        }}
        className="pointer-events-auto flex max-h-[min(80dvh,40rem)] w-full max-w-xl animate-in flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-xl outline-none fade-in-0 slide-in-from-top-4 motion-reduce:animate-none"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
          <ChatVoiceOrbShape status={status} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold" data-chat-voice-status={status}>
              {chatVoiceStatusLabel(status, t)}
              {phase === 'ended' ? null : (
                <span className="pl-2 font-normal text-muted-foreground tabular-nums">
                  {chatVoiceClock(now - startedAt / 1000)}
                </span>
              )}
            </p>
            <button
              type="button"
              onClick={() => showChat(chat)}
              title={t('components.chatVoice.showInChat', 'Show in chat')}
              className="block max-w-full cursor-pointer truncate text-left text-xs text-muted-foreground hover:text-foreground hover:underline"
            >
              {model ? `${chat.title} · ${model}` : chat.title}
            </button>
          </div>
          <Button
            type="button"
            variant={settings ? 'secondary' : 'ghost'}
            size="icon-sm"
            aria-pressed={settings}
            aria-label={t('components.chatVoice.settings.title', 'Voice settings')}
            data-chat-voice-gear=""
            onClick={() => setSettings((open) => !open)}
          >
            <Settings className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('components.chatVoice.closePanel', 'Close the voice panel')}
            data-chat-voice-collapse=""
            onClick={close}
          >
            <ChevronUp className="size-4" />
          </Button>
        </header>
        {notice ? (
          <p className="shrink-0 border-b border-border px-3 py-2 text-sm text-destructive">
            {notice}
          </p>
        ) : null}
        <ChatVoiceError />
        {recording ? (
          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek">
            <ChatVoiceOwnVoice />
          </div>
        ) : settings ? (
          <ChatVoiceSettings />
        ) : (
          <>
            {phase === 'live' ? <ChatVoiceMeters /> : null}
            <ChatVoiceTasks tasks={tasks ?? []} />
            <ChatVoiceTranscript
              turns={turns}
              empty={
                phase === 'connecting'
                  ? t('components.chatVoice.connectingLong', 'Connecting to the voice…')
                  : status === 'paused' || status === 'pausedMuted'
                    ? t(
                        'components.chatVoice.pausedEmpty',
                        'Paused. Say "resume listening" or tap Resume.'
                      )
                    : buttonMode
                      ? t(
                          'components.chatVoice.emptyButton',
                          'Press Listen, then say what you need.'
                        )
                      : t('components.chatVoice.empty', 'Listening. Say what you need.')
              }
            />
          </>
        )}
        <Waiting chat={chat} />
        {phase === 'live' && !recording ? (
          <div className="flex shrink-0 flex-col items-center gap-2 border-t border-border px-2 py-2 empty:hidden">
            <ChatVoiceModeSwitch />
            <ChatVoiceOnlyYou />
            <ChatVoiceTalkButton />
          </div>
        ) : null}
        <Controls chat={chat} />
      </section>
    </div>
  )
}
