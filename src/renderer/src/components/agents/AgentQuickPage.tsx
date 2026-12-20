import { useCallback, useState } from 'react'
import { ArrowLeft, Loader2, Zap } from 'lucide-react'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useWebViewWindow } from '@/lib/phone-layout/web-view-window'
import { useTouchKeyDevice } from '@/lib/phone-layout/phone-layout'
import type { AgentsWhoami } from '../../../../shared/agents/agents-contract'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { isDenied, toAgentsFailure, type AgentsCall, type AgentsFailure } from './agents-api'
import { chatDraftKey, readChatDraft } from './agents-chat-model'
import { failureNoticeFor, StateNotice, useAgentsAction } from './AgentsUi'
import { useAgentsLoad } from './use-agents-data'
import { QuickContent } from './QuickContent'

type QuickProps = {
  call: AgentsCall
  instanceId: string
  hostId?: string
  actor?: AgentsWhoami
  onDenied?: () => void
  onBack: () => void
}

function draftFor(me: AgentsWhoami, instanceId: string, hostId?: string) {
  const key = (host: string) =>
    chatDraftKey(me.userId, JSON.stringify(['quick', host, me.organizationId, instanceId]))
  const origin = key(window.location.origin)
  const canonical = key(hostId ?? LOCAL_EXECUTION_HOST_ID)
  if (!isWebClientLocation()) {
    return canonical
  }
  // Older Agents links used the origin. Existing host-specific drafts always take priority.
  if (!hostId || (!readChatDraft(canonical) && readChatDraft(origin))) {
    return origin
  }
  return canonical
}

export function AgentQuickPage({
  call,
  instanceId,
  hostId,
  actor,
  onDenied,
  onBack
}: QuickProps): React.JSX.Element {
  const t = useTranslate()
  const touch = useTouchKeyDevice()
  const embedded = useWebViewWindow()
  const [denied, setDenied] = useState<AgentsFailure | null>(null)
  const checked = useCallback<AgentsCall>(
    (method, params) =>
      call(method, params).catch((error: unknown) => {
        const failure = toAgentsFailure(error)
        if (isDenied(failure)) {
          setDenied(failure)
          onDenied?.()
        } else if (
          failure.code === 'not_found' &&
          (method === 'agents.quick.list' || method === 'agents.instances.get')
        ) {
          setDenied(failure)
        }
        throw error
      }),
    [call, onDenied]
  )
  const verify = async () => {
    const me = await checked('agents.whoami', undefined)
    if (actor && (actor.userId !== me.userId || actor.organizationId !== me.organizationId)) {
      onDenied?.()
      throw new Error(t('agents.quick.changedAccount', 'Account changed. Reopen Quick.'))
    }
    const instance = await checked('agents.instances.get', { instanceId })
    return { me, name: instance.name, draftKey: draftFor(me, instanceId, hostId) }
  }
  const { state, reload, setData } = useAgentsLoad(verify, [checked, instanceId, hostId, actor])
  const access = useAgentsAction()
  async function checkAccess() {
    const verified = await access.run(verify)
    if (verified) {
      setData(verified)
      setDenied(null)
    }
  }
  const refusal = denied ?? (state.status === 'denied' ? state.failure : null)
  const ready = !refusal && state.status === 'ready' ? state.data : null
  return (
    <section
      data-quick-page={instanceId}
      aria-label={t('agents.quick.title', 'Quick')}
      className="flex min-h-0 min-w-0 flex-1 h-full flex-col overflow-hidden bg-background text-foreground"
      style={
        embedded && !actor
          ? { zoom: 'clamp(1, calc(var(--orca-unit, 1px) / 1px), 2.6)' }
          : undefined
      }
    >
      <header className="flex shrink-0 min-w-0 items-center gap-2 border-b border-border px-3 py-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="pointer-coarse:size-11"
          aria-label={t('agents.quick.goBack', 'Go back')}
          onClick={onBack}
        >
          <ArrowLeft aria-hidden className="size-4" />
        </Button>
        <Zap className="size-4 shrink-0" aria-hidden />
        <h1 className="truncate text-sm font-semibold">{t('agents.quick.title', 'Quick')}</h1>
        {ready ? (
          <span className="min-w-0 truncate text-sm text-muted-foreground">{ready.name}</span>
        ) : null}
      </header>
      {ready ? (
        <QuickContent
          key={ready.draftKey}
          call={checked}
          actor={ready.me}
          instanceId={instanceId}
          draftKey={ready.draftKey}
          touch={touch}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-5 text-center">
          {refusal?.code === 'unauthenticated' || refusal?.code === 'revoked' ? (
            <>
              <p role="status" className="text-sm text-muted-foreground">
                {access.error?.code === 'unauthenticated'
                  ? t('agents.quick.waitingAccess', 'Access hasn’t been granted yet.')
                  : access.error
                    ? t('agents.quick.accessError', 'Could not check access.')
                    : t('agents.quick.access', 'Access required.')}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="pointer-coarse:h-11"
                disabled={access.busy}
                onClick={() => void checkAccess()}
              >
                {access.busy ? (
                  <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
                ) : null}
                {t('agents.quick.checkAccess', 'Check access')}
              </Button>
            </>
          ) : refusal?.code === 'not_found' ? (
            <StateNotice
              kind="denied"
              title={t(
                'agents.quick.unavailable',
                'This agent is unavailable or your access has changed.'
              )}
              onRetry={() => void checkAccess()}
            />
          ) : refusal ? (
            failureNoticeFor(refusal, undefined, t)
          ) : state.status === 'error' || state.status === 'denied' ? (
            failureNoticeFor(state.failure, reload, t)
          ) : (
            <StateNotice kind="loading" />
          )}
        </div>
      )}
    </section>
  )
}
