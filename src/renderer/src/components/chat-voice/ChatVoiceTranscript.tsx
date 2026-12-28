// What was said: you on the right, the voice on the left, and what was handed to the chat. It
// follows the newest line until you scroll up, then offers a way back down.
import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown, AudioLines, CornerDownRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { ChatVoiceTurn } from './chat-voice-memory'

const NEAR_BOTTOM_PX = 32

function Turn({ turn }: { turn: ChatVoiceTurn }): React.JSX.Element {
  const t = useTranslate()
  if (turn.who === 'you') {
    return (
      <p
        data-chat-voice-turn="you"
        className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-muted px-3 py-1.5 break-words"
      >
        {turn.text}
      </p>
    )
  }
  if (turn.who === 'voice') {
    return (
      <p data-chat-voice-turn="voice" className="flex max-w-[92%] items-start gap-2 break-words">
        <AudioLines
          aria-label={t('components.chatVoice.voiceName', 'Voice')}
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        />
        <span className="min-w-0">{turn.text}</span>
      </p>
    )
  }
  if (turn.who === 'sent') {
    return (
      <p
        data-chat-voice-turn="sent"
        className="flex max-w-[92%] items-start gap-2 text-xs break-words text-muted-foreground"
      >
        <CornerDownRight className="mt-0.5 size-3.5 shrink-0" />
        <span className="min-w-0">{turn.text}</span>
      </p>
    )
  }
  return (
    <p
      data-chat-voice-turn="note"
      className="text-center text-xs break-words text-muted-foreground"
    >
      {turn.text}
    </p>
  )
}

export function ChatVoiceTranscript({
  turns,
  empty
}: {
  turns: ChatVoiceTurn[]
  empty: string
}): React.JSX.Element {
  const t = useTranslate()
  const scroller = useRef<HTMLDivElement>(null)
  const [following, setFollowing] = useState(true)
  const newest = turns.at(-1)?.at
  const toBottom = () => scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  useLayoutEffect(() => {
    if (following) {
      toBottom()
    }
  }, [following, newest])
  return (
    <div className="relative flex min-h-24 flex-1 flex-col">
      <div
        ref={scroller}
        role="log"
        onScroll={(event) => {
          const box = event.currentTarget
          setFollowing(box.scrollHeight - box.scrollTop - box.clientHeight <= NEAR_BOTTOM_PX)
        }}
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto scrollbar-sleek px-3 py-2 text-sm"
      >
        {turns.length === 0 ? (
          <p className="m-auto text-center text-muted-foreground">{empty}</p>
        ) : (
          turns.map((turn) => <Turn key={`${turn.at}-${turn.who}`} turn={turn} />)
        )}
      </div>
      {!following && turns.length > 0 ? (
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => {
            setFollowing(true)
            toBottom()
          }}
          className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-border shadow-md"
        >
          <ArrowDown className="size-3.5" />
          {t('components.chatVoice.latest', 'Latest')}
        </Button>
      ) : null}
    </div>
  )
}
