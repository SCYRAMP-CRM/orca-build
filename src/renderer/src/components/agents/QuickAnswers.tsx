import { useEffect, useRef } from 'react'
import { Folder, House, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { failureNoticeFor } from './AgentsUi'
import type { AgentsCall } from './agents-api'
import { useAgentsLoad, useAgentsPaged } from './use-agents-data'
import { useDocumentVisible } from './use-document-visible'
import type { QuickQuestion } from './use-quick-question'

type Scope = { call: AgentsCall; instanceId: string }

export function QuickAnswers({
  call,
  instanceId,
  assigned,
  selected,
  select
}: Scope & {
  assigned: QuickQuestion[]
  selected: string | null
  select: (id: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const history = useAgentsPaged(
    (cursor) => call('agents.quick.list', { instanceId, cursor, limit: 12 }),
    (item) => item.assignmentId,
    [call, instanceId]
  )
  const shown = new Set(assigned.map((q) => q.assignmentId))
  const rows = [...assigned, ...history.items.filter((q) => !shown.has(q.assignmentId))]
  const active = rows.find((row) => row.assignmentId === selected) ?? rows[0]
  return (
    <>
      {active ? (
        <QuickAnswer
          key={active.assignmentId}
          question={active}
          call={call}
          instanceId={instanceId}
        />
      ) : null}
      {history.failure ? failureNoticeFor(history.failure, history.reload, t) : null}
      {rows.length > 1 || history.hasMore ? (
        <details key={`history-${active?.assignmentId}`} className="min-w-0">
          <summary className="cursor-pointer rounded-md py-1 text-sm text-muted-foreground hover:text-foreground">
            {t('agents.quick.recent', 'Recent questions')}
          </summary>
          <ul className="scrollbar-sleek mt-1 max-h-48 divide-y divide-border overflow-y-auto">
            {rows
              .filter((row) => row !== active)
              .map((row) => (
                <li key={row.assignmentId}>
                  <Button
                    type="button"
                    variant="ghost-inset"
                    className="h-auto w-full justify-start text-left"
                    onClick={() => select(row.assignmentId)}
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate">{row.text}</span>
                      <span className="truncate text-xs font-normal text-muted-foreground">
                        {answerSource(row)}
                      </span>
                    </span>
                  </Button>
                </li>
              ))}
          </ul>
          {history.hasMore ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={history.loadingMore}
              onClick={history.loadMore}
            >
              {history.loadingMore
                ? t('agents.state.loading', 'Loading…')
                : t('agents.list.more', 'Show more')}
            </Button>
          ) : null}
        </details>
      ) : null}
    </>
  )
}

function answerSource(question: QuickQuestion): string {
  const floor = question.floorName || question.floorId
  return floor && floor !== question.chatName
    ? `${floor} · ${question.chatName}`
    : question.chatName
}

/** Only the selected, unanswered question needs a refresh. Closing Quick releases this timer. */
function QuickAnswer({
  call,
  instanceId,
  question
}: Scope & { question: QuickQuestion }): React.JSX.Element {
  const t = useTranslate()
  const visible = useDocumentVisible()
  const wait = useRef(1000)
  const { assignmentId } = question
  const { state, reload } = useAgentsLoad(
    () => call('agents.quick.status', { instanceId, assignmentId }),
    [call, instanceId, assignmentId]
  )
  useEffect(() => {
    if (!visible || state.status !== 'ready' || state.data.status !== 'pending') {
      return
    }
    const timer = setTimeout(reload, wait.current)
    wait.current = Math.min(5000, wait.current + 750)
    return () => clearTimeout(timer)
  }, [visible, state, reload])
  const Icon = question.floorId ? Folder : House
  const result = state.data
  return (
    <section
      data-quick-answer={assignmentId}
      className="flex min-w-0 flex-col gap-2 border-t border-border pt-3"
    >
      <p className="scrollbar-sleek max-h-24 self-end overflow-y-auto rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
        {question.text}
      </p>
      <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon aria-hidden className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">{answerSource(question)}</span>
      </div>
      {state.status === 'error' || state.status === 'denied' ? (
        failureNoticeFor(state.failure, reload, t)
      ) : result?.status === 'failed' ? (
        <p role="alert" className="text-sm text-destructive [overflow-wrap:anywhere]">
          {result.message}
        </p>
      ) : result?.status === 'complete' ? (
        <p
          aria-live="polite"
          className="scrollbar-sleek max-h-64 overflow-y-auto text-sm leading-relaxed whitespace-pre-wrap select-text [overflow-wrap:anywhere]"
        >
          {result.reply.text}
        </p>
      ) : (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
          {result
            ? t('agents.quick.waiting', 'Waiting for a reply…')
            : t('agents.quick.checking', 'Checking for a reply…')}
        </p>
      )}
    </section>
  )
}
