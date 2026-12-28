// Listen and Done (item 350): one turn. A tap on Listen opens it and the next tap, Done, sends; holding and letting go sends.
// Cancel drops what was said. In Listen and Done this is the one big button and the microphone is closed between turns; in Normal
// it is a small Listen button for one manual turn, silence does not end it, and the call stays in Normal afterwards.
import { useEffect, useRef } from 'react'
import { Mic, MicOff, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  cancelTalk,
  talkDown,
  talkLost,
  talkTap,
  talkUp,
  useChatVoiceTalkStore
} from './chat-voice-button-mode'
import { useChatVoiceStore } from './chat-voice-store'

export function ChatVoiceTalkButton({
  compact = false
}: {
  /** Smaller, for the strip beside the orb. */
  compact?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const live = useChatVoiceStore((s) => s.phase === 'live')
  const mode = useChatVoiceTalkStore((s) => s.mode)
  const known = useChatVoiceTalkStore((s) => s.modeKnown)
  const muted = useChatVoiceStore((s) => s.muted)
  const listening = useChatVoiceTalkStore((s) => s.listening)
  const note = useChatVoiceTalkStore((s) => s.talkNote)
  const pointer = useRef<number | null>(null)
  // The button going away in the middle of a hold ends the hold: the microphone is never left open behind a vanished button.
  useEffect(
    () => () => {
      if (pointer.current !== null) {
        talkLost()
      }
    },
    []
  )
  // Only a service that can switch modes takes the press. The strip beside the orb carries it only in Listen and Done.
  if (!live || !known || (compact && mode !== 'listen-done')) {
    return null
  }
  const big = mode === 'listen-done'
  // In Normal the microphone is the owner's mute switch: a muted one would send a manual turn nothing.
  const blocked = mode === 'normal' && muted && !listening
  const label = listening
    ? t('components.chatVoice.talk.listening', 'Listening. Tap Done to send')
    : t('components.chatVoice.talk.notListening', 'Not listening. Tap Listen to talk')
  return (
    <div data-chat-voice-talk="" className="pointer-events-auto flex flex-col items-center gap-1">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant={listening ? 'default' : big ? 'secondary' : 'outline'}
          aria-pressed={listening}
          disabled={blocked}
          title={
            blocked ? t('components.chatVoice.talk.unmuteFirst', 'Unmute to use Listen') : undefined
          }
          aria-label={label}
          data-chat-voice-talk-button={listening ? 'listening' : 'closed'}
          // The pointer is captured so that a drag off the button, or a touch the system takes, still ends it.
          onPointerDown={(event) => {
            if (event.button !== 0) {
              return
            }
            pointer.current = event.pointerId
            event.currentTarget.setPointerCapture?.(event.pointerId)
            talkDown()
          }}
          onPointerUp={(event) => {
            if (pointer.current !== event.pointerId) {
              return
            }
            pointer.current = null
            talkUp()
          }}
          onPointerCancel={() => {
            pointer.current = null
            talkLost()
          }}
          onLostPointerCapture={() => {
            if (pointer.current !== null) {
              pointer.current = null
              talkLost()
            }
          }}
          onContextMenu={(event) => event.preventDefault()}
          onKeyUp={(event) => {
            // The key already did its work on the way down; a browser would click on the way up.
            if (event.key === ' ') {
              event.preventDefault()
            }
          }}
          onKeyDown={(event) => {
            if (event.key === ' ' || event.key === 'Enter') {
              event.preventDefault()
              if (!event.repeat) {
                talkTap()
              }
            } else if (event.key === 'Escape' && listening) {
              event.stopPropagation()
              cancelTalk()
            }
          }}
          className={cn(
            'touch-none select-none rounded-full',
            compact
              ? 'h-12 min-w-44 px-5 text-sm'
              : big
                ? 'h-16 min-w-56 px-8 text-base'
                : 'h-10 min-w-36 px-6 text-sm'
          )}
        >
          {listening || !big ? <Mic className="size-5" /> : <MicOff className="size-5" />}
          {listening
            ? t('components.chatVoice.talk.sendLabel', 'Done')
            : t('components.chatVoice.talk.startLabel', 'Listen')}
        </Button>
        {listening ? (
          <Button
            type="button"
            variant="outline"
            size={compact ? 'icon' : 'icon-lg'}
            aria-label={t('components.chatVoice.talk.cancel', 'Cancel: drop what I said')}
            title={t('components.chatVoice.talk.cancel', 'Cancel: drop what I said')}
            data-chat-voice-talk-cancel=""
            onClick={() => cancelTalk()}
            className="rounded-full"
          >
            <X className="size-5" />
          </Button>
        ) : null}
      </div>
      {note ? (
        <p role="status" className="text-xs text-muted-foreground">
          {noteText(note, t)}
        </p>
      ) : null}
    </div>
  )
}

function noteText(note: string, t: ReturnType<typeof useTranslate>): string {
  switch (note) {
    case 'touch':
      return t('components.chatVoice.talk.noteTouch', 'The touch was lost. Nothing was sent.')
    case 'hidden':
      return t(
        'components.chatVoice.talk.noteHidden',
        'The page went out of view. Nothing was sent.'
      )
    case 'microphone':
      return t(
        'components.chatVoice.talk.noteMicrophone',
        'The microphone was taken away. Nothing was sent.'
      )
    case 'connection':
      return t(
        'components.chatVoice.talk.noteConnection',
        'The connection dropped. Nothing was sent.'
      )
    case 'moved':
      return t(
        'components.chatVoice.talk.noteMoved',
        'The call moved to another chat. Nothing was sent.'
      )
    case 'mode':
      return t(
        'components.chatVoice.talk.noteMode',
        'The mode changed, so the turn ended. What you were saying was not sent.'
      )
    case 'long':
      return t(
        'components.chatVoice.talk.noteLong',
        'The microphone was open for 5 minutes, so it was closed. Nothing was sent.'
      )
    default:
      return t('components.chatVoice.talk.noteCancelled', 'Nothing was sent.')
  }
}
