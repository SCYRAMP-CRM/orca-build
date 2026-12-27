// A Claude chat's team subscription as its host reports it. Null hides the control: another agent,
// or a host that has no subscriptions to offer this viewer.

import { createContext, useCallback, useEffect, useMemo, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { ClaudeSubscriptionStatus } from '../../../../../shared/claude-subscriptions/claude-subscription-status'

/** The server moves a chat on its own; a chat on screen with a CRM sign-in behind it re-reads where it is. */
const REFRESH_MS = 60_000

export type NativeChatClaudeSubscription = {
  status: ClaudeSubscriptionStatus
  refresh: () => Promise<void>
  pick: (subscriptionId: string) => Promise<void>
}

export const NativeChatClaudeSubscriptionContext =
  createContext<NativeChatClaudeSubscription | null>(null)

export function useNativeChatClaudeSubscription(input: {
  target: RuntimeClientTarget
  sessionId: string
  agent: string
  isVisible: boolean
  isWorking: boolean
}): NativeChatClaudeSubscription | null {
  const { target, sessionId, isVisible, isWorking } = input
  const shown = input.agent === 'claude' && isVisible
  const [read, setRead] = useState<{ sessionId: string; status: ClaudeSubscriptionStatus } | null>(
    null
  )
  const status = read?.sessionId === sessionId ? read.status : null

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const next = await callRuntimeRpc<ClaudeSubscriptionStatus>(
        target,
        'claudeSubscription.status',
        { chatId: sessionId },
        { background: true }
      )
      setRead({ sessionId, status: next })
    } catch {
      // An older host, or a viewer it is not for.
      setRead(null)
    }
  }, [target, sessionId])

  useEffect(() => {
    if (shown) {
      void refresh()
    }
  }, [shown, isWorking, refresh])

  const signedIn = status?.signedIn === true
  useEffect(() => {
    if (!shown || !signedIn) {
      return
    }
    const timer = window.setInterval(() => void refresh(), REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [shown, signedIn, refresh])

  return useMemo(() => {
    if (!shown || !status) {
      return null
    }
    return {
      status,
      refresh,
      async pick(subscriptionId) {
        const next = await callRuntimeRpc<ClaudeSubscriptionStatus>(
          target,
          'claudeSubscription.pick',
          { chatId: sessionId, subscriptionId },
          { timeoutMs: 30_000 }
        )
        setRead({ sessionId, status: next })
      }
    }
  }, [shown, status, refresh, target, sessionId])
}
