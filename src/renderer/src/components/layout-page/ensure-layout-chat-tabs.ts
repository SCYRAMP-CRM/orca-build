import { useEffect, useRef } from 'react'
import { useAppStore } from '@/store'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { refreshPairedStructuredSessionTab } from '@/lib/agent-session/open/structured-session-restore'
import { runtimeTargetForOwnerEnvironment } from '@/runtime/rpc/targets/runtime-client-target'
import { resolvePane } from './layout-chats'
import { activeTabOf } from './layout-ops'
import type { LayoutPaneRef, LayoutState } from './layout-model'

const RETRY_MS = 4000
const MAX_TRIES = 4

/**
 * A window only holds the tabs it has opened or been told about; a saved layout (or a restart) can name a chat whose tab
 * this window has not got. This asks the server for that one chat's tab, without opening or moving anything, so the
 * chat can be drawn where the layout puts it. Gives up after a few tries (then the chat counts as gone).
 */
export async function ensureChatTab(ref: LayoutPaneRef): Promise<void> {
  const state = useAppStore.getState()
  if (
    resolvePane(ref, { [ref.worktreeId]: state.unifiedTabsByWorktree[ref.worktreeId] }).status ===
    'ready'
  ) {
    return
  }
  const target = runtimeTargetForOwnerEnvironment(
    runtimeEnvironmentIdOrLocalUnlessTwin(state, ref.worktreeId)
  )
  if (target.kind !== 'environment') {
    return
  }
  try {
    await refreshPairedStructuredSessionTab(target.environmentId, ref.worktreeId, ref.sessionId, {})
  } catch {
    // The next try, or "not available", answers it.
  }
}

/** Keeps asking for the tabs of the chats in use (one per screen) until they are here. */
export function useEnsureChatTabs(refs: readonly (LayoutPaneRef | null)[], enabled: boolean): void {
  const tries = useRef(new Map<string, { n: number; at: number; busy: boolean }>())
  // oxlint-disable-next-line app-store-performance/no-whole-hot-map-selector -- a layout's chats can be in any workspace; the hook looks for each of them in every workspace's tabs
  const tabs = useAppStore((state) => state.unifiedTabsByWorktree)
  const key = refs.map((ref) => (ref ? `${ref.worktreeId}\u0000${ref.sessionId}` : '-')).join('|')
  useEffect(() => {
    if (!enabled) {
      return
    }
    let timer: number | undefined
    const run = (): void => {
      let again = false
      for (const ref of refs) {
        if (!ref) {
          continue
        }
        const loaded =
          resolvePane(ref, { [ref.worktreeId]: tabs[ref.worktreeId] }).status === 'ready'
        const id = `${ref.worktreeId}\u0000${ref.sessionId}`
        const entry = tries.current.get(id) ?? { n: 0, at: 0, busy: false }
        if (loaded) {
          tries.current.delete(id)
          continue
        }
        if (entry.busy || entry.n >= MAX_TRIES) {
          continue
        }
        again = true
        if (Date.now() - entry.at >= RETRY_MS || entry.n === 0) {
          entry.busy = true
          entry.n += 1
          entry.at = Date.now()
          tries.current.set(id, entry)
          void ensureChatTab(ref).finally(() => {
            entry.busy = false
          })
        }
      }
      if (again) {
        timer = window.setTimeout(run, RETRY_MS)
      }
    }
    run()
    return () => window.clearTimeout(timer)
    // `refs` is read through `key`; `tabs` re-runs the loop when something loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, tabs])
}

/** The chat in use on each screen (on one screen: the one last used) needs its tab here. */
export function useEnsureActiveChatTabs(
  state: LayoutState,
  oneScreen: boolean,
  enabled: boolean
): void {
  const inUse = Array.from({ length: oneScreen ? 1 : state.count }, (_, screen) =>
    activeTabOf(state, oneScreen ? state.focusedIndex : screen)
  )
  useEnsureChatTabs(inUse, enabled)
}
