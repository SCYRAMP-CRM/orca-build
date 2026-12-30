import { runWithFinally } from '@/lib/run-with-finally'
// What the Subscription service tab shows, read from this host. It reads when the tab opens, on Refresh and at most once a
// minute while the tab is in view; no token, pass or cookie is ever in what it reads.

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  installWindowVisibilityInterval,
  isWindowVisible
} from '@/lib/window-activity/window-visibility-interval'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  ClaudeSubscriptionChatList,
  ClaudeSubscriptionPreferredResult,
  ClaudeSubscriptionSource,
  ClaudeSubscriptionStatus
} from '../../../../../shared/claude-subscriptions/claude-subscription-status'

export const SUBSCRIPTION_OVERVIEW_REFRESH_MS = 60_000

export type ClaudeSubscriptionOverview = {
  status: ClaudeSubscriptionStatus
  list: ClaudeSubscriptionChatList
}

export type ClaudeSubscriptionOverviewState =
  | { kind: 'loading' }
  /** An older host with no subscription service, or a viewer it is not for. */
  | { kind: 'unavailable' }
  | { kind: 'ready'; overview: ClaudeSubscriptionOverview; refreshing: boolean }

export function useClaudeSubscriptionOverview(target: RuntimeClientTarget): {
  state: ClaudeSubscriptionOverviewState
  refresh: () => void
  /** Where Claude chats get their login. Rejects when the host refuses; the page then reads again. */
  setSource: (source: ClaudeSubscriptionSource) => Promise<void>
  /** The person's choice of subscription (null: Automatic). Rejects when the host cannot be asked; the page then reads again. */
  setPreferred: (
    subscriptionId: string | null
  ) => Promise<ClaudeSubscriptionPreferredResult['result']>
} {
  const [state, setState] = useState<ClaudeSubscriptionOverviewState>({ kind: 'loading' })
  const generation = useRef(0)

  const load = useCallback(
    async (fresh: boolean): Promise<void> => {
      const mine = ++generation.current
      setState((previous) =>
        previous.kind === 'ready' ? { ...previous, refreshing: true } : previous
      )
      try {
        const [status, list] = await Promise.all([
          callRuntimeRpc<ClaudeSubscriptionStatus>(
            target,
            'claudeSubscription.status',
            fresh ? { fresh: true, choice: true } : { choice: true },
            { background: true }
          ),
          callRuntimeRpc<ClaudeSubscriptionChatList>(
            target,
            'claudeSubscription.chats',
            {},
            {
              background: true
            }
          )
        ])
        if (mine === generation.current) {
          setState({ kind: 'ready', overview: { status, list }, refreshing: false })
        }
      } catch {
        if (mine === generation.current) {
          setState((previous) =>
            previous.kind === 'ready' ? { ...previous, refreshing: false } : { kind: 'unavailable' }
          )
        }
      }
    },
    [target]
  )

  useEffect(() => {
    // The server moves chats on its own, so refresh the list while it is visible.
    const stopRefreshing = installWindowVisibilityInterval({
      run: () => {
        if (isWindowVisible()) {
          void load(false)
        }
      },
      intervalMs: SUBSCRIPTION_OVERVIEW_REFRESH_MS
    })
    return () => {
      generation.current += 1
      stopRefreshing()
    }
  }, [load])

  const refresh = useCallback(() => void load(true), [load])
  const setSource = useCallback(
    async (source: ClaudeSubscriptionSource): Promise<void> => {
      return runWithFinally(
        async () => {
          await callRuntimeRpc<ClaudeSubscriptionStatus>(
            target,
            'claudeSubscription.setSource',
            { source },
            { timeoutMs: 30_000 }
          )
        },
        async () => {
          await load(true)
        }
      )
    },
    [target, load]
  )
  const setPreferred = useCallback(
    async (subscriptionId: string | null): Promise<ClaudeSubscriptionPreferredResult['result']> => {
      return runWithFinally(
        async () => {
          const answer = await callRuntimeRpc<ClaudeSubscriptionPreferredResult>(
            target,
            'claudeSubscription.setPreferred',
            { subscriptionId },
            { timeoutMs: 30_000 }
          )
          return answer.result
        },
        async () => {
          await load(true)
        }
      )
    },
    [target, load]
  )
  return { state, refresh, setSource, setPreferred }
}
