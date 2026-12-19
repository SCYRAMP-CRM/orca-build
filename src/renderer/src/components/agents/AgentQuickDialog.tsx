import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUp, Loader2, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useTouchKeyDevice } from '@/lib/phone-layout/phone-layout'
import { isImeCompositionKeyDown } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import type { AgentsWhoami } from '../../../../shared/agents/agents-contract'
import { isDenied, toAgentsFailure, type AgentsCall, type AgentsFailure } from './agents-api'
import { chatDraftKey } from './agents-chat-model'
import { failureNoticeFor, StateNotice, textareaClass, useAgentsAction } from './AgentsUi'
import { QuickAnswers } from './QuickAnswers'
import { QuickFloorChoices, QuickRoutePicker } from './QuickRoutePicker'
import { useAgentsLoad } from './use-agents-data'
import { useQuickQuestion, type QuickQuestion } from './use-quick-question'

type QuickProps = {
  call: AgentsCall
  instanceId: string
  instanceName: string
  hostId?: string
  actor?: AgentsWhoami
  onDenied?: () => void
  onClose: () => void
}

export function AgentQuickDialog(props: QuickProps): React.JSX.Element {
  const { call, actor, hostId, instanceId, instanceName, onClose, onDenied } = props
  const t = useTranslate()
  const touch = useTouchKeyDevice()
  const [denied, setDenied] = useState<AgentsFailure | null>(null)
  const checked = useCallback<AgentsCall>(
    (method, params) =>
      call(method, params).catch((error: unknown) => {
        const failure = toAgentsFailure(error)
        if (isDenied(failure)) {
          setDenied(failure)
          onDenied?.()
        }
        throw error
      }),
    [call, onDenied]
  )
  const access = useAgentsAction()
  const { state, reload, setData } = useAgentsLoad(
    () => (actor ? Promise.resolve(actor) : checked('agents.whoami', undefined)),
    [actor, checked]
  )
  const refusal = denied ?? (state.status === 'denied' ? state.failure : null)
  const needsAccess = refusal?.code === 'unauthenticated'
  const me = state.status === 'ready' ? state.data : null
  // Recheck the host even when the dialog was opened with a previously valid actor.
  // Keep the question and history unmounted until identity is confirmed again.
  const checkAccess = async () => {
    const verified = await access.run(() => checked('agents.whoami', undefined))
    if (verified) {
      setData(verified)
      setDenied(null)
    }
  }
  const draftKey =
    me &&
    chatDraftKey(
      me.userId,
      JSON.stringify(['quick', hostId ?? window.location.origin, me.organizationId, instanceId])
    )
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
    >
      <DialogContent
        size="form"
        phoneSheet
        scrollable
        showCloseButton
        overlayClassName="z-[64]"
        className="z-[65] max-h-[calc(100dvh-2rem)]"
        onOpenAutoFocus={(event) => {
          if (touch) {
            event.preventDefault()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>
            <span className="flex min-w-0 items-center gap-2">
              <Zap aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 truncate">
                {t('agents.quick.title', 'Quick')} · {instanceName}
              </span>
            </span>
          </DialogTitle>
          <DialogDescription aria-live="polite">
            {needsAccess
              ? access.error?.code === 'unauthenticated'
                ? t('agents.quick.waitingAccess', 'Access hasn’t been granted yet.')
                : access.error
                  ? t('agents.quick.accessError', 'Could not check access.')
                  : t('agents.quick.access', 'Access required.')
              : t(
                  'agents.quick.hint',
                  'Auto picks an available chat. Choose a Floor or Home to direct your question.'
                )}
          </DialogDescription>
        </DialogHeader>
        {needsAccess ? (
          <Button
            type="button"
            size="sm"
            className="self-start pointer-coarse:h-11"
            disabled={access.busy}
            onClick={() => void checkAccess()}
          >
            {access.busy ? (
              <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
            ) : null}
            {t('agents.quick.checkAccess', 'Check access')}
          </Button>
        ) : denied ? (
          failureNoticeFor(denied, undefined, t)
        ) : state.status === 'error' || state.status === 'denied' ? (
          failureNoticeFor(state.failure, reload, t)
        ) : draftKey ? (
          <QuickContent
            key={draftKey}
            call={checked}
            instanceId={instanceId}
            draftKey={draftKey}
            touch={touch}
          />
        ) : (
          <StateNotice kind="loading" />
        )}
      </DialogContent>
    </Dialog>
  )
}

function QuickContent({
  call,
  instanceId,
  draftKey,
  touch
}: Pick<QuickProps, 'call' | 'instanceId'> & {
  draftKey: string
  touch: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const input = useRef<HTMLTextAreaElement>(null)
  const [assigned, setAssigned] = useState<QuickQuestion[]>([])
  const [selected, select] = useState<string | null>(null)
  const { draft, notice, edit, canSend, send } = useQuickQuestion(
    call,
    instanceId,
    draftKey,
    (question) => {
      setAssigned((before) => [
        question,
        ...before.filter((q) => q.assignmentId !== question.assignmentId)
      ])
      select(question.assignmentId)
    }
  )
  const sending = notice?.status === 'sending'
  useEffect(() => {
    if (!touch) {
      input.current?.focus({ preventScroll: true })
    }
  }, [touch])
  return (
    <div className="flex min-w-0 flex-col gap-3" data-agent-quick={instanceId}>
      <textarea
        ref={input}
        rows={3}
        className={cn(textareaClass, 'max-h-40 min-h-16 resize-none pointer-coarse:text-base')}
        placeholder={t('agents.quick.placeholder', 'Ask a question…')}
        aria-label={t('agents.quick.question', 'Quick question')}
        value={draft.text}
        onChange={(event) => edit(event.target.value, draft.route)}
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            !touch &&
            !event.shiftKey &&
            !isImeCompositionKeyDown(event)
          ) {
            event.preventDefault()
            if (!event.repeat) {
              void send(draft)
            }
          }
        }}
      />
      <div className="flex min-w-0 items-center justify-between gap-2">
        <QuickRoutePicker
          call={call}
          instanceId={instanceId}
          route={draft.route}
          choose={(route) => edit(draft.text, route)}
        />
        <Button
          type="button"
          size="sm"
          disabled={!canSend || sending}
          className="size-9 pointer-coarse:size-11 sm:w-auto"
          aria-label={t('agents.quick.send', 'Send question')}
          onClick={() => void send(draft)}
        >
          {sending ? (
            <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
          ) : (
            <ArrowUp aria-hidden className="size-4" />
          )}
          <span className="hidden sm:inline">{t('agents.chat.send', 'Send')}</span>
        </Button>
      </div>
      {draft.text.trim().length > 20_000 ? (
        <p role="alert" className="text-xs text-destructive">
          {t('agents.quick.tooLong', 'Use up to 20,000 characters.')}
        </p>
      ) : null}
      {notice ? (
        <div className="flex min-w-0 flex-col gap-2 text-sm" data-quick-state={notice.status}>
          {notice.draft !== draft ? (
            <p className="line-clamp-2 text-muted-foreground [overflow-wrap:anywhere]">
              {notice.draft.text}
            </p>
          ) : null}
          {notice.status === 'sending' ? (
            <p role="status" className="text-muted-foreground">
              {t('agents.quick.sending', 'Sending your question…')}
            </p>
          ) : notice.status === 'clarify' ? (
            <QuickFloorChoices
              floors={notice.floors}
              send={(floor) => void send(notice.draft, floor)}
            />
          ) : (
            <>
              <p role="alert" className="text-muted-foreground [overflow-wrap:anywhere]">
                {notice.status === 'busy'
                  ? t(
                      'agents.quick.busy',
                      'All matching chats are busy. Try again or choose a different destination.'
                    )
                  : t('agents.quick.failed', 'Could not send this question. Try again.')}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => void send(notice.draft)}
              >
                {t('agents.state.retry', 'Try again')}
              </Button>
            </>
          )}
        </div>
      ) : null}
      <QuickAnswers
        call={call}
        instanceId={instanceId}
        assigned={assigned}
        selected={selected}
        select={select}
      />
    </div>
  )
}
