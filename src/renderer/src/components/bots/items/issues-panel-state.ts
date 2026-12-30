// Which issues the right sidebar's Issues panel shows, and where the user is in it. Screen only: it
// is never saved, and a press of any sidebar tab (or a chat switch, for one bot or Floor) puts the
// sidebar back as it was.
import { useSyncExternalStore } from 'react'
import { shownPluginPanelTab } from '@/components/right-sidebar/plugin-panels/plugin-panel-retention'
import { canShowRightSidebarForView } from '@/components/right-sidebar/visibility/right-sidebar-visibility'
import { readBots } from '@/lib/bot-catalog'
import { botRefKey } from '@/lib/bot-hosts'
import { useAppStore } from '@/store'
import { getIndexedRepoMap } from '@/store/repos/repository-catalog-index'
import { getIndexedWorktreeMap } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import type { AppState } from '@/store/types'
import { isNamedLeadBot } from '../../../../../shared/bots/lead-bot'
import { findBotByWorkspace } from '../bot-workspace'
import type { IssuesView } from './issues-panel-model'

export type IssuesScope =
  | { kind: 'lead' }
  | { kind: 'bot'; botKey: string; name: string }
  | { kind: 'floor'; repoId: string; name: string }

export type IssuesPanelState = {
  scope: IssuesScope | null
  /** The sidebar's route when the panel opened; any later route press leaves the panel. */
  routeRequestId: number
  workspaceId: string | null
  maximized: boolean
  /** Null: not picked, so the first of 'others' and 'bot' with something in it. */
  view: IssuesView | null
  filter: 'now' | 'done'
  /** The issue on screen; null until the list has one. */
  selected: { botKey: string; uid: string } | null
  /** Which of the two a narrow panel shows. */
  tab: 'issues' | 'issue'
  diagram: boolean
  /** The selected issue's own comments and reply box are up. */
  replying: boolean
}

const CLOSED: IssuesPanelState = {
  scope: null,
  routeRequestId: 0,
  workspaceId: null,
  maximized: false,
  view: null,
  filter: 'now',
  selected: null,
  tab: 'issue',
  diagram: false,
  replying: false
}

let current: IssuesPanelState = CLOSED
const listeners = new Set<() => void>()

export function readIssuesPanel(): IssuesPanelState {
  return current
}

export function updateIssuesPanel(patch: Partial<IssuesPanelState>): void {
  current = { ...current, ...patch }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useIssuesPanel(): IssuesPanelState {
  return useSyncExternalStore(subscribe, readIssuesPanel, readIssuesPanel)
}

export function issuesPanelShown(
  panel: IssuesPanelState,
  app: Pick<AppState, 'rightSidebarRouteRequestId' | 'activeWorktreeId'>
): boolean {
  return (
    panel.scope !== null &&
    panel.routeRequestId === app.rightSidebarRouteRequestId &&
    (panel.scope.kind === 'lead' || panel.workspaceId === app.activeWorktreeId)
  )
}

export function useIssuesPanelShown(): boolean {
  const panel = useIssuesPanel()
  const routeRequestId = useAppStore((s) => s.rightSidebarRouteRequestId)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  return issuesPanelShown(panel, {
    rightSidebarRouteRequestId: routeRequestId,
    activeWorktreeId
  })
}

/** The plugin panel to show: none while the Issues panel has the sidebar. */
export function useShownPluginPanelTab(sidebarShowsPanels: boolean, tab: string): string | null {
  const issuesShown = useIssuesPanelShown()
  return shownPluginPanelTab(sidebarShowsPanels && !issuesShown, tab)
}

function sameScope(a: IssuesScope, b: IssuesScope): boolean {
  if (a.kind === 'bot' && b.kind === 'bot') {
    return a.botKey === b.botKey
  }
  if (a.kind === 'floor' && b.kind === 'floor') {
    return a.repoId === b.repoId
  }
  return a.kind === b.kind
}

/** Opens the sidebar on `scope`'s issues; the same press again closes the sidebar. */
function toggleIssues(scope: IssuesScope): void {
  const app = useAppStore.getState()
  if (
    app.rightSidebarOpen &&
    issuesPanelShown(current, app) &&
    current.scope &&
    sameScope(current.scope, scope)
  ) {
    updateIssuesPanel(CLOSED)
    app.setRightSidebarOpen(false)
    return
  }
  app.setRightSidebarOpen(true)
  updateIssuesPanel({
    ...CLOSED,
    maximized: current.maximized,
    scope,
    routeRequestId: useAppStore.getState().rightSidebarRouteRequestId,
    workspaceId: app.activeWorktreeId
  })
}

export function closeIssuesPanel(): void {
  updateIssuesPanel(CLOSED)
  useAppStore.getState().setRightSidebarOpen(false)
}

/** The Lead view: every issue of every bot of yours. */
export function toggleAllIssues(): boolean {
  if (!canShowRightSidebarForView(useAppStore.getState().activeView)) {
    return false
  }
  toggleIssues({ kind: 'lead' })
  return true
}

/** The scope the chat on screen asks for: its bot (the Lead Bot sees all), else its Floor; null
 *  where it is neither. */
export function chatIssuesScope(app: AppState): IssuesScope | null {
  const workspaceId = app.activeWorktreeId
  if (!workspaceId) {
    return null
  }
  const bot = findBotByWorkspace(readBots(), workspaceId)
  if (bot) {
    return isNamedLeadBot(bot)
      ? { kind: 'lead' }
      : { kind: 'bot', botKey: botRefKey(bot), name: bot.name }
  }
  const repoId = getIndexedWorktreeMap(selectWorktreesByRepo(app)).get(workspaceId)?.repoId
  if (!repoId) {
    return null
  }
  return {
    kind: 'floor',
    repoId,
    name: getIndexedRepoMap(app.repos).get(repoId)?.displayName ?? ''
  }
}

/** Ctrl+L: this chat's issues. False where the chat has none of its own, so the chord stays the
 *  plain sidebar toggle. */
export function toggleChatIssues(): boolean {
  const app = useAppStore.getState()
  if (!canShowRightSidebarForView(app.activeView)) {
    return false
  }
  const scope = chatIssuesScope(app)
  if (!scope) {
    return false
  }
  toggleIssues(scope)
  return true
}

/** A Floor's chats as this window knows them: the chat tabs open in its workspaces. */
export function selectFloorChatIds(
  app: Pick<AppState, 'worktreesByRepo' | 'unifiedTabsByWorktree'>,
  repoId: string
): string[] {
  return (selectWorktreesByRepo(app)[repoId] ?? []).flatMap((worktree) =>
    (app.unifiedTabsByWorktree[worktree.id] ?? []).flatMap((tab) =>
      tab.contentType === 'agent-session' ? [tab.entityId] : []
    )
  )
}
