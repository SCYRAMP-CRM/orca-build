// The gray orb: it breathes with your voice while listening and with its own voice while speaking.
import { useRef } from 'react'
import { MicOff, Pause, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/class-names'
import type { ChatVoiceStatus } from './chat-voice-status'
import { useChatVoiceLevels } from './use-chat-voice-levels'

export function ChatVoiceOrbShape({
  status,
  className
}: {
  status: ChatVoiceStatus
  className?: string
}): React.JSX.Element {
  const halo = useRef<HTMLSpanElement>(null)
  const core = useRef<HTMLSpanElement>(null)
  useChatVoiceLevels(({ mic, voice }) => {
    const speaking = status === 'speaking'
    const live = speaking || status === 'hearing' || status === 'listening'
    const level = live ? (speaking ? voice : mic) : 0
    if (halo.current) {
      halo.current.style.transform = `scale(${0.75 + level * 0.55})`
      halo.current.style.opacity = String(Math.min(1, level * 2))
    }
    if (core.current) {
      core.current.style.transform = `scale(${1 + level * 0.18})`
    }
  })
  const busy = status === 'thinking' || status === 'connecting' || status === 'working'
  return (
    <span
      aria-hidden="true"
      data-chat-voice-orb={status}
      className={cn('relative flex size-10 shrink-0 items-center justify-center', className)}
    >
      <span
        ref={halo}
        className="absolute inset-0 rounded-full bg-muted-foreground/30 opacity-0 transition-transform duration-75 motion-reduce:hidden"
      />
      {busy ? (
        <span className="absolute inset-[6%] animate-spin rounded-full border-2 border-muted-foreground/25 border-t-muted-foreground motion-reduce:animate-none" />
      ) : null}
      <span
        ref={core}
        className={cn(
          'relative flex size-[68%] items-center justify-center rounded-full bg-radial-[at_32%_28%] from-muted to-muted-foreground shadow-sm ring-1 ring-border transition-transform duration-75 motion-reduce:!transform-none',
          (status === 'muted' ||
            status === 'closed' ||
            status === 'paused' ||
            status === 'pausedMuted' ||
            status === 'ended') &&
            'from-muted to-muted',
          status === 'error' && 'from-destructive/20 to-destructive/40 ring-destructive'
        )}
      >
        {status === 'error' ? <TriangleAlert className="size-[55%] text-destructive" /> : null}
        {status === 'muted' ? <MicOff className="size-[55%] text-muted-foreground" /> : null}
        {status === 'paused' || status === 'pausedMuted' ? (
          <Pause className="size-[50%] fill-current text-muted-foreground" />
        ) : null}
      </span>
    </span>
  )
}
