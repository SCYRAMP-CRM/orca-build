// The work a chat runs behind its conversation (background agents, commands), as the voice names it: one row for each, also for a
// while after it ended, so that the voice can say how it ended.
import type { StructuredAgentSessionState } from '../../../../shared/agent-session/view/live-read/structured-agent-session-reducer'
import { redactVoiceText } from './chat-voice-redaction'

const JOBS = 20

export type ChatVoiceJob = {
  /** The provider's task id: the same through the job's life, and what stop_background names. */
  id: string
  name: string
  /** What it does now, when that is known. */
  activity: string
  ended: boolean
  outcome: '' | 'completed' | 'failed' | 'cancelled'
  /** Its last message. */
  result: string
}

const OUTCOMES = { succeeded: 'completed', failed: 'failed', cancelled: 'cancelled' } as const

const words = (text: string | undefined, max: number): string => {
  const plain = redactVoiceText(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return plain.length > max ? `${plain.slice(0, max)}…` : plain
}

export function chatVoiceJobs(state: StructuredAgentSessionState): ChatVoiceJob[] {
  const background = state.backgroundTasks
  const children = new Map(
    (background?.children ?? []).flatMap((child) =>
      child.providerId ? [[child.providerId, child] as const] : []
    )
  )
  const jobs = new Map<string, ChatVoiceJob>()
  const add = (task: { id: string; name?: string; description?: string }, ended: boolean): void => {
    const child = children.get(task.id)
    const outcome = child?.outcome
    jobs.set(task.id, {
      id: task.id,
      name: words(
        task.description || child?.description || task.name || child?.name || 'a job',
        160
      ),
      activity:
        ended || !child?.operation
          ? ''
          : words(
              [child.operation.toolName, child.operation.input].filter(Boolean).join(': '),
              160
            ),
      ended,
      outcome: ended && outcome && outcome !== 'unknown' ? OUTCOMES[outcome] : '',
      result: ended ? words(child?.lastMessage, 600) : ''
    })
  }
  for (const [id, child] of children) {
    if (!child.parentChildWorkId) {
      add({ id }, child.membership === 'settled')
    }
  }
  for (const task of background?.settledTasks ?? []) {
    add(task, true)
  }
  for (const task of background?.tasks ?? []) {
    add(task, false)
  }
  return [...jobs.values()].slice(-JOBS)
}
