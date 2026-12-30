// The work the voice handed down, and where each piece stands.
import { useEffect, useState } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { Check, CircleSlash, Clock, Hand, Loader2, X } from 'lucide-react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { ChatVoicePanelData } from './chat-voice-memory'

type Task = ChatVoicePanelData['tasks'][number]

export function chatVoiceClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** The time now in seconds, redrawn once a second. */
export function useSecondsNow(): number {
  const [now, setNow] = useState(() => Date.now() / 1000)
  useEffect(() => {
    return installWindowVisibilityInterval({
      run: () => setNow(Date.now() / 1000),
      intervalMs: 1000
    })
  }, [])
  return now
}

function look(state: string, t: Translate): { word: string; icon: React.JSX.Element } {
  const icon = 'size-3.5 shrink-0 text-muted-foreground'
  switch (state) {
    case 'sending':
      return {
        word: t('components.chatVoice.task.sending', 'sending'),
        icon: <Loader2 className={`${icon} animate-spin`} />
      }
    case 'queued':
      return {
        word: t('components.chatVoice.task.queued', 'waiting its turn'),
        icon: <Clock className={icon} />
      }
    case 'running':
      return {
        word: t('components.chatVoice.task.running', 'working'),
        icon: <Loader2 className={`${icon} animate-spin`} />
      }
    case 'waiting':
    case 'needs you':
      return {
        word: t('components.chatVoice.task.waiting', 'needs you'),
        icon: <Hand className={icon} />
      }
    case 'completed':
      return {
        word: t('components.chatVoice.task.completed', 'done'),
        icon: <Check className={icon} />
      }
    case 'failed':
      return {
        word: t('components.chatVoice.task.failed', 'failed'),
        icon: <X className="size-3.5 shrink-0 text-destructive" />
      }
    case 'cancelled':
      return {
        word: t('components.chatVoice.task.cancelled', 'cancelled'),
        icon: <CircleSlash className={icon} />
      }
    default:
      return { word: state, icon: <Clock className={icon} /> }
  }
}

export function ChatVoiceTasks({ tasks }: { tasks: Task[] }): React.JSX.Element | null {
  const t = useTranslate()
  const now = useSecondsNow()
  if (tasks.length === 0) {
    return null
  }
  return (
    <div className="shrink-0 border-b border-border px-3 py-2">
      <p className="pb-1 text-xs font-medium text-muted-foreground">
        {t('components.chatVoice.workingOn', 'Working on')}
      </p>
      <ul className="max-h-28 overflow-y-auto scrollbar-sleek">
        {tasks.map((task) => {
          const { word, icon } = look(task.state, t)
          return (
            <li
              key={task.n}
              data-chat-voice-task={task.state}
              className="flex items-center gap-2 py-0.5 text-sm"
            >
              {icon}
              <span className="min-w-0 flex-1 truncate" title={task.title}>
                {task.title}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {word} · {chatVoiceClock((task.ended ?? now) - task.since)}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
