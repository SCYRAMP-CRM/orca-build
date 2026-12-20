import { useCallback, useState } from 'react'
import { Loader2, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import { useWebViewWindow } from '@/lib/phone-layout/web-view-window'
import { useTouchKeyDevice } from '@/lib/phone-layout/phone-layout'
import type { AgentsWhoami } from '../../../../shared/agents/agents-contract'
import { isDenied, toAgentsFailure, type AgentsCall, type AgentsFailure } from './agents-api'
import { chatDraftKey } from './agents-chat-model'
import { failureNoticeFor, StateNotice, useAgentsAction } from './AgentsUi'
import { useAgentsLoad } from './use-agents-data'

import { QuickContent } from './QuickContent'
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
  const embedded = useWebViewWindow()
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
    () => checked('agents.whoami', undefined),
    [actor, checked]
  )
  const refusal = denied ?? (state.status === 'denied' ? state.failure : null)
  const needsAccess = refusal?.code === 'unauthenticated' || refusal?.code === 'revoked'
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
        style={
          embedded
            ? {
                zoom: 'clamp(1, calc(var(--orca-unit, 1px) / 1px), 2.6)',
                maxWidth: 'min(520px, calc(100% - 1rem))',
                maxHeight: 'calc(100% - 1.5rem)'
              }
            : undefined
        }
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
                  'agents.quick.contextHint',
                  'Auto follows a topic or finds an available chat. You can also choose Home or a Floor.'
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
        ) : draftKey && me ? (
          <QuickContent
            key={draftKey}
            actor={me}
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
