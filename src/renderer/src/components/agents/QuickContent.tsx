import { useEffect, useRef } from 'react'
import { ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { isImeCompositionKeyDown } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import type { AgentsWhoami } from '../../../../shared/agents/agents-contract'
import type { AgentsCall } from './agents-api'
import { StateNotice, textareaClass } from './AgentsUi'
import { QuickAnswers, answerSource } from './QuickAnswers'
import { QuickFloorChoices, QuickRoutePicker } from './QuickRoutePicker'
import { useQuickHistory } from './use-quick-history'
import { useQuickQuestion } from './use-quick-question'

export function QuickContent({
  call,
  instanceId,
  draftKey,
  actor,
  touch
}: { call: AgentsCall; instanceId: string } & {
  draftKey: string
  actor: AgentsWhoami
  touch: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const input = useRef<HTMLTextAreaElement>(null)
  const scope = {
    call,
    instanceId,
    viewer: { userId: actor.userId, organizationId: actor.organizationId }
  }
  const { history, error, refresh, more } = useQuickHistory(call, instanceId, actor)
  const { draft, notices, edit, send, retry, dismiss } = useQuickQuestion(scope, draftKey, refresh)
  const topic = history?.rows.find((row) => row.assignmentId === draft.followUp)
  const blocked =
    Boolean(draft.followUp && !topic) ||
    (typeof draft.route === 'object' && !history?.floors.includes(draft.route.id))
  const canSend = !blocked && draft.text.trim().length > 0 && draft.text.trim().length <= 20000
  const ready = Boolean(history)
  useEffect(() => {
    if (!touch) {
      input.current?.focus({ preventScroll: true })
    }
  }, [touch, ready])
  return (
    <div className="flex min-w-0 flex-col gap-3" data-agent-quick={instanceId}>
      {error ? (
        <div role="alert" className="flex items-center justify-between gap-1 text-sm">
          {t('agents.quick.reconnect', 'Checking the connection…')}
          <Button type="button" size="sm" variant="ghost" onClick={refresh}>
            {t('agents.state.retry', 'Try again')}
          </Button>
        </div>
      ) : null}
      {history ? (
        <>
          <QuickAnswers
            rows={history.rows}
            topic={topic?.topicId}
            scope={scope}
            more={history.more ? more : undefined}
            follow={(row) => {
              edit(blocked ? '' : draft.text, 'auto', row?.assignmentId)
              input.current?.focus()
            }}
            retry={(row) => void retry(row)}
          />
          {topic || blocked ? (
            <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <span className="min-w-0 flex-1 truncate">
                {topic
                  ? `${answerSource(topic)} · ${topic.summary}`
                  : t('agents.quick.changed', 'Destination unavailable. Draft retained.')}
              </span>
              <Button
                type="button"
                variant="ghost-inset"
                size="xs"
                onClick={() => edit(blocked ? '' : draft.text, 'auto')}
              >
                {t('agents.quick.clearTopic', 'New topic')}
              </Button>
            </div>
          ) : null}
          <textarea
            ref={input}
            rows={3}
            className={cn(textareaClass, 'max-h-40 min-h-16 resize-none pointer-coarse:text-base')}
            placeholder={t('agents.quick.placeholder', 'Ask a question…')}
            aria-label={t('agents.quick.question', 'Quick question')}
            value={blocked ? '' : draft.text}
            disabled={blocked}
            onChange={(event) => edit(event.target.value, draft.route, draft.followUp)}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !touch &&
                !event.shiftKey &&
                !isImeCompositionKeyDown(event)
              ) {
                event.preventDefault()
                if (!event.repeat && canSend) {
                  void send(draft)
                }
              }
            }}
          />
          <div className="flex min-w-0 items-center justify-between gap-2">
            <QuickRoutePicker
              call={call}
              instanceId={instanceId}
              route={blocked ? 'auto' : draft.route}
              choose={(route) => edit(blocked ? '' : draft.text, route)}
            />
            <Button
              type="button"
              size="sm"
              disabled={!canSend}
              className="h-9 min-w-9 shrink-0 pointer-coarse:h-11 pointer-coarse:min-w-11"
              aria-label={t('agents.quick.send', 'Send question')}
              onClick={() => void send(draft)}
            >
              <ArrowUp aria-hidden className="size-4" />
              <span className="hidden sm:inline pointer-coarse:hidden">
                {t('agents.chat.send', 'Send')}
              </span>
            </Button>
          </div>
          {draft.text.trim().length > 20_000 ? (
            <p role="alert" className="text-xs text-destructive">
              {t('agents.quick.tooLong', 'Use up to 20,000 characters.')}
            </p>
          ) : null}
          {notices.map((notice) => {
            const attempt = notice.draft
            if (history.rows.some((row) => row.requestKey === attempt.requestKey)) {
              return null
            }
            if (typeof attempt.route === 'object' && !history.floors.includes(attempt.route.id)) {
              return null
            }
            if (
              attempt.followUp &&
              !history.rows.some((row) => row.assignmentId === attempt.followUp)
            ) {
              return null
            }
            const invalid = notice.status === 'error' && notice.failure.code === 'invalid_argument'
            return (
              <div
                key={attempt.requestKey}
                className="flex min-w-0 flex-col gap-2 text-sm"
                data-quick-state={notice.status}
              >
                <p className="line-clamp-2 text-muted-foreground [overflow-wrap:anywhere]">
                  {attempt.text}
                </p>
                {notice.status === 'sending' ? (
                  <p role="status">{t('agents.quick.sending', 'Sending your question…')}</p>
                ) : notice.status === 'clarify' ? (
                  <>
                    <QuickFloorChoices
                      floors={notice.floors.filter((f) => history.floors.includes(f.id))}
                      send={(floor) => void send(attempt, floor)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="self-start"
                      onClick={() => void send(attempt, 'home')}
                    >
                      {t('agents.quick.home', 'Home')}
                    </Button>
                  </>
                ) : (
                  <>
                    <p role="alert">
                      {invalid
                        ? t(
                            'agents.quick.removePrivate',
                            'Check the destination and remove private content.'
                          )
                        : t(
                            'agents.quick.unconfirmed',
                            'No confirmation yet. Retry checks the same request.'
                          )}
                    </p>
                    {!invalid ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="self-start"
                        onClick={() => void send(attempt)}
                      >
                        {t('agents.state.retry', 'Try again')}
                      </Button>
                    ) : null}
                  </>
                )}
                {notice.status !== 'sending' ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="self-start"
                    size="xs"
                    onClick={() => dismiss(attempt)}
                  >
                    {t('agents.quick.dismiss', 'Dismiss')}
                  </Button>
                ) : null}
              </div>
            )
          })}
        </>
      ) : error ? null : (
        <StateNotice kind="loading" />
      )}
    </div>
  )
}
