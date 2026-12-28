import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { isStructuredTab } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import type { LayoutPaneRef } from './layout-model'
import { ownWorkspaceKeys } from '../../lib/workspace/ownership/own-workspace-entries'

/** A removed workspace has no record to name it; its id ends in the folder name, which is what the owner knows it by. */
export function workspaceFallbackName(worktreeId: string): string {
  const parts = worktreeId.split(/[\\/]/)
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    if (parts[index]) {
      return parts[index]
    }
  }
  return worktreeId
}

type TabsByWorktree = Record<string, readonly Tab[] | undefined>

export type ResolvedPane =
  | {
      status: 'ready'
      tab: Tab & { contentType: 'agent-session' }
      agent: NonNullable<Tab['agentSessionAgent']>
    }
  | { status: 'missing' }

/** The real tab a window points at, found by session id (a tab id can change on a reload). Missing means closed or gone. */
export function resolvePane(ref: LayoutPaneRef, tabsByWorktree: TabsByWorktree): ResolvedPane {
  const tabs = tabsByWorktree[ref.worktreeId] ?? []
  const tab =
    tabs.find((candidate) => isStructuredTab(candidate) && candidate.entityId === ref.sessionId) ??
    tabs.find((candidate) => isStructuredTab(candidate) && candidate.id === ref.tabId)
  if (!tab || !isStructuredTab(tab) || !tab.agentSessionAgent) {
    return { status: 'missing' }
  }
  return { status: 'ready', tab, agent: tab.agentSessionAgent }
}

export type LayoutChatRow = {
  worktreeId: string
  tabId: string
  sessionId: string
  title: string
  workspaceName: string
  projectName: string | null
}

export type LayoutCatalog = {
  workspaceName: (worktreeId: string) => { name: string; project: string | null } | null
  /** The agent catalog's name for a chat (an agent's Home or Floor chat live in workspaces the list above does not hold). */
  chatName?: (sessionId: string) => { title: string; place: string; project: string | null } | null
}

/** Every chat of every workspace this window knows, one row per chat, named like the sidebar names its workspace. */
export function listLayoutChats(
  tabsByWorktree: TabsByWorktree,
  catalog: LayoutCatalog
): LayoutChatRow[] {
  const rows: LayoutChatRow[] = []
  for (const worktreeId of ownWorkspaceKeys(tabsByWorktree)) {
    const workspace = catalog.workspaceName(worktreeId)
    for (const tab of tabsByWorktree[worktreeId] ?? []) {
      if (!isStructuredTab(tab) || !tab.agentSessionAgent) {
        continue
      }
      const named = catalog.chatName?.(tab.entityId) ?? null
      if (!workspace && !named) {
        continue
      }
      rows.push({
        worktreeId,
        tabId: tab.id,
        sessionId: tab.entityId,
        title:
          named?.title ?? ((tab.customLabel ?? tab.label ?? '').trim() || (workspace?.name ?? '')),
        workspaceName: named?.place ?? workspace?.name ?? '',
        projectName: named ? named.project : (workspace?.project ?? null)
      })
    }
  }
  rows.sort(
    (a, b) => a.workspaceName.localeCompare(b.workspaceName) || a.title.localeCompare(b.title)
  )
  return rows
}

export function chatRowMatches(row: LayoutChatRow, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return true
  }
  return [row.title, row.workspaceName, row.projectName ?? ''].some((part) =>
    part.toLowerCase().includes(needle)
  )
}
