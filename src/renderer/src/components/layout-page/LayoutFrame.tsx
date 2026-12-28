import './layout-frame.css'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { Button } from '@/components/ui/button'
import { selectFocusedChatTab } from '@/lib/focused-chat-workers'
import { PaneCard } from '../tab-group/panel/PaneCard'
import { isStructuredTab } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import { LayoutChatDirectoryFeeders } from './layout-chat-directory'
import { LayoutChatPicker } from './LayoutChatPicker'
import { LayoutChatView } from './LayoutChatView'
import { LayoutTabRow, type LayoutRowEntry, type LayoutTabRowActions } from './LayoutTabRow'
import type { LayoutPaneRef, LayoutState } from './layout-model'
import { activeTabOf, findTab, phoneRow } from './layout-ops'
import { resolvePane, type LayoutChatRow } from './layout-chats'
import { chatToShowInApp, ordinaryPlacement, type OpenSurface } from './layout-sync'
import { useLayoutStore } from './layout-store'
import { showTabInApp, takeNewTabIntent } from './open-layout-chat'
import { useLayoutCatalog, useLayoutChats } from './use-layout-chats'
import { useChatLoading } from './use-layout-tab-info'
import { useEnsureActiveChatTabs } from './ensure-layout-chat-tabs'
import { useOneScreenMode } from './use-one-screen-mode'

/** How long after a load the app's own restoring of its open chat is not taken for the owner opening a chat. */
const LOAD_SETTLE_MS = 4000

function useLayoutSnapshotState(): LayoutState {
  const count = useLayoutStore((state) => state.count)
  const screens = useLayoutStore((state) => state.screens)
  const focusedIndex = useLayoutStore((state) => state.focusedIndex)
  return useMemo(() => ({ count, screens, focusedIndex }), [count, screens, focusedIndex])
}

/** The app's own open surface, read as the layout needs it. */
function useOpenSurface(): OpenSurface {
  const open = useAppStore(
    useShallow((state) => {
      if (state.activeView !== 'terminal' || !state.activeWorktreeId) {
        return { kind: 'none' as const, worktreeId: '', sessionId: '', tabId: '' }
      }
      const tab = selectFocusedChatTab(state, state.activeWorktreeId)
      return tab
        ? {
            kind: 'chat' as const,
            worktreeId: state.activeWorktreeId,
            sessionId: tab.entityId,
            tabId: tab.id
          }
        : { kind: 'other' as const, worktreeId: '', sessionId: '', tabId: '' }
    })
  )
  return useMemo(
    () =>
      open.kind === 'chat'
        ? {
            kind: 'chat',
            chat: { worktreeId: open.worktreeId, sessionId: open.sessionId, tabId: open.tabId }
          }
        : { kind: open.kind },
    [open.kind, open.worktreeId, open.sessionId, open.tabId]
  )
}

/**
 * Keeps the layout and the app's own chat view in step, from anywhere a chat can be opened (sidebar, search, Goals,
 * Items, the Agents page, notifications, links): a chat that is already a tab is shown there; any other takes the place
 * of the tab in use on the screen last used ("Open in new tab" adds one instead). Then, if the layout shows something
 * else than the app's view does (a pressed tab, a closed tab, a saved layout applied), the app opens what the layout
 * shows.
 */
function useLayoutSync(engaged: boolean, oneScreen: boolean, open: OpenSurface): void {
  const ready = useAppStore((state) => state.persistedUIReady)
  const state = useLayoutSnapshotState()
  const lastOpenKey = useRef<string | null | undefined>(undefined)
  // The app restores its own open chat a moment after a load. Until the owner does something (or a few seconds pass) that
  // is not an open to follow: a layout that holds chats keeps its tabs and the app follows the layout instead.
  const armed = useRef(false)
  useEffect(() => {
    if (!engaged) {
      return
    }
    const arm = (): void => {
      armed.current = true
    }
    window.addEventListener('pointerdown', arm, true)
    window.addEventListener('keydown', arm, true)
    const timer = window.setTimeout(arm, LOAD_SETTLE_MS)
    return () => {
      window.removeEventListener('pointerdown', arm, true)
      window.removeEventListener('keydown', arm, true)
      window.clearTimeout(timer)
    }
  }, [engaged])
  const guard = useRef({ at: 0, count: 0 })
  const openKey =
    open.kind === 'chat' ? `${open.chat.worktreeId}\u0000${open.chat.sessionId}` : open.kind
  // The tabs a pending app-side open waits for: the effect runs again when they load.
  const wanted = chatToShowInApp(state, open, oneScreen)
  const wantedLoaded = useAppStore((store) =>
    wanted
      ? resolvePane(wanted, { [wanted.worktreeId]: store.unifiedTabsByWorktree[wanted.worktreeId] })
          .status === 'ready'
      : false
  )
  useLayoutEffect(() => {
    if (!engaged || !ready) {
      return
    }
    const layout = useLayoutStore.getState()
    // The first look after a load: a layout that holds chats is kept as it was saved (the app follows it, below); only a
    // layout with no chat yet takes the chat the app has open, as its one tab.
    const holdsChats = layout.screens.some((screen) => screen.tabs.some((tab) => tab !== null))
    if (!armed.current && holdsChats) {
      lastOpenKey.current = openKey
    } else if (open.kind === 'chat' && lastOpenKey.current !== openKey) {
      lastOpenKey.current = openKey
      if (takeNewTabIntent(open.chat.sessionId)) {
        layout.openInNewTab(open.chat)
      } else {
        layout.showChat(open.chat)
      }
    } else if (open.kind !== 'chat') {
      lastOpenKey.current = openKey
    }
    const fresh = useLayoutStore.getState()
    const next = chatToShowInApp(
      { count: fresh.count, screens: fresh.screens, focusedIndex: fresh.focusedIndex },
      open,
      oneScreen
    )
    if (!next) {
      return
    }
    // A guard against two views that disagree for good: at most a few opens a second.
    const now = Date.now()
    if (now - guard.current.at > 1000) {
      guard.current = { at: now, count: 0 }
    }
    if (guard.current.count >= 6) {
      return
    }
    guard.current.count += 1
    showTabInApp(next)
  }, [engaged, ready, open, openKey, oneScreen, state, wantedLoaded])
}

export function LayoutFrame({
  children,
  reserveLeft = false,
  reserveRight = false
}: {
  /** The app's own chat page column: drawn once, in the screen whose open tab is the app's open chat. */
  children: React.ReactNode
  reserveLeft?: boolean
  reserveRight?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const activeView = useAppStore((state) => state.activeView)
  const engaged = isWebClientLocation() && activeView === 'terminal'
  const oneScreen = useOneScreenMode()
  const state = useLayoutSnapshotState()
  const open = useOpenSurface()
  useLayoutSync(engaged, oneScreen, open)
  useEnsureActiveChatTabs(state, oneScreen, engaged)
  const store = useLayoutStore
  const shownCount = oneScreen ? 1 : state.count
  const placement = ordinaryPlacement(state, open, oneScreen)
  const hostScreen = Math.min(shownCount - 1, placement.screen)
  const worktreeTabsAllChats = useAppStore((app) => {
    const worktreeId = app.activeWorktreeId
    const tabs = worktreeId ? app.unifiedTabsByWorktree[worktreeId] : undefined
    return Boolean(tabs && tabs.length > 0 && tabs.every((tab) => isStructuredTab(tab)))
  })

  const actions = useMemo<LayoutTabRowActions>(
    () => ({
      activate: (entry) => {
        const layout = store.getState()
        layout.activateTab(entry.screen, entry.index)
        if (entry.tab) {
          showIfOrdinary(entry.tab, entry.screen)
        }
      },
      close: (entry) => {
        const before = store.getState()
        const wasShown = activeTabOf(before, entry.screen)
        before.closeTab(entry.screen, entry.index)
        const after = store.getState()
        // The chat the app's view showed was closed: the neighbour (if any) takes its place there.
        const next = activeTabOf(after, entry.screen)
        if (entry.tab && wasShown && wasShown.sessionId === entry.tab.sessionId && next) {
          showIfOrdinary(next, entry.screen)
        }
      },
      add: (screen) => {
        const layout = store.getState()
        layout.addEmptyTab(screen === -1 ? layout.focusedIndex : screen)
      },
      move: (entry, toScreen, toIndex) => {
        store.getState().moveTab(entry.screen, entry.index, toScreen, toIndex)
      }
    }),
    // showIfOrdinary only reads the store at call time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store]
  )

  const ordinaryRef = useRef({ placement, oneScreen, open })
  useEffect(() => {
    ordinaryRef.current = { placement, oneScreen, open }
  })

  function showIfOrdinary(ref: LayoutPaneRef, screen: number): void {
    const { placement: now, oneScreen: single, open: surface } = ordinaryRef.current
    // The screen that draws the app's view, or any screen on a phone, or a layout whose app view is hidden: the app opens it.
    if (single || !now.visible || now.screen === screen || surface.kind !== 'chat') {
      showTabInApp(ref)
    }
  }

  const rows: LayoutRowEntry[][] = useMemo(() => {
    if (oneScreen) {
      return [
        phoneRow(state).map((entry) => ({
          screen: entry.screen,
          index: entry.index,
          tab: entry.tab
        }))
      ]
    }
    return Array.from({ length: state.count }, (_, screen) =>
      state.screens[screen].tabs.map((tab, index) => ({ screen, index, tab }))
    )
  }, [oneScreen, state])

  const focused = Math.min(state.count - 1, Math.max(0, state.focusedIndex))
  const activeKeyOf = (screen: number): string | null => {
    // A terminal opened by hand in the app's view: no tab of that screen is "the open one".
    if (open.kind === 'other' && (oneScreen || screen === hostScreen)) {
      return null
    }
    const index = state.screens[screen].tabs.length > 0 ? state.screens[screen].activeIndex : -1
    return index >= 0 ? `${screen}:${index}` : null
  }
  const rowActive = (position: number): string | null =>
    oneScreen ? activeKeyOf(focused) : activeKeyOf(position)

  if (!engaged) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1" data-layout-frame="">
        <div key="host" data-layout-host="" className="flex min-h-0 min-w-0 flex-1 flex-col">
          {children}
        </div>
      </div>
    )
  }

  const hideOrdinaryStrip = placement.visible && open.kind === 'chat' && worktreeTabsAllChats
  return (
    <div
      data-layout-frame=""
      data-layout-engaged=""
      data-layout-screens={shownCount}
      data-layout-hide-strip={hideOrdinaryStrip ? '' : undefined}
      className="grid min-h-0 min-w-0 flex-1"
      style={{
        gridTemplateColumns: `repeat(${shownCount}, minmax(0, 1fr))`,
        gridTemplateRows: 'var(--app-header-height) minmax(0, 1fr)'
      }}
    >
      <LayoutChatDirectoryFeeders key="directory" />
      {rows.map((entries, position) => (
        <div
          key={`row-${position}`}
          className="min-w-0"
          style={{ gridColumn: position + 1, gridRow: 1 }}
          onPointerDownCapture={() => store.getState().focusPane(oneScreen ? focused : position)}
        >
          <LayoutTabRow
            entries={entries}
            activeKey={rowActive(position)}
            screenIndex={oneScreen ? -1 : position}
            screenCount={state.count}
            actions={actions}
            reserveLeft={reserveLeft && position === 0}
            reserveRight={reserveRight && position === shownCount - 1}
            readOnlyOrder={oneScreen}
          />
        </div>
      ))}
      <div
        key="host"
        data-layout-host=""
        data-layout-host-screen={hostScreen + 1}
        data-layout-host-hidden={placement.visible ? undefined : ''}
        className="flex min-h-0 min-w-0 flex-col"
        style={{
          gridColumn: hostScreen + 1,
          gridRow: 2,
          display: placement.visible ? undefined : 'none'
        }}
        onPointerDownCapture={() => store.getState().focusPane(hostScreen)}
        onFocusCapture={() => store.getState().focusPane(hostScreen)}
      >
        {children}
      </div>
      {oneScreen
        ? null
        : Array.from({ length: state.count }, (_, screen) =>
            screen === hostScreen && placement.visible ? null : (
              <LayoutScreenCell
                key={`cell-${screen}`}
                screen={screen}
                column={screen + 1}
                state={state}
                label={t('components.layoutPage.screenN', 'Screen {{n}}', { n: screen + 1 })}
              />
            )
          )}
      {oneScreen && !placement.visible ? (
        <LayoutScreenCell screen={focused} column={1} single state={state} label="" />
      ) : null}
    </div>
  )
}

/** What a screen shows when the app's own view is not drawn in it: a chat of its own, an empty tab's picker, or the notice for a chat that is gone. */
function LayoutScreenCell({
  screen,
  column,
  single = false,
  state,
  label
}: {
  screen: number
  /** The grid column it sits in: its own screen's, or the only one on a phone. */
  column: number
  /** One screen (a phone): the screens are not numbered for the owner. */
  single?: boolean
  state: LayoutState
  label: string
}): React.JSX.Element {
  const t = useTranslate()
  const tab = activeTabOf(state, screen)
  const empty = state.screens[screen].tabs[state.screens[screen].activeIndex] === null
  const rows = useLayoutChats()
  const catalog = useLayoutCatalog()
  const store = useLayoutStore
  const tabs = useAppStore((app) => (tab ? app.unifiedTabsByWorktree[tab.worktreeId] : undefined))
  const resolved = useMemo(
    () => (tab ? resolvePane(tab, { [tab.worktreeId]: tabs }) : null),
    [tab, tabs]
  )
  const activeIndex = state.screens[screen].activeIndex
  const loading = useChatLoading(tab)
  const showPicker = !tab
  const columnOf = (row: LayoutChatRow): number | null => {
    const found = findTab(state, row)
    return found ? found.screen + 1 : null
  }
  const pick = (row: LayoutChatRow): void => {
    const ref = { worktreeId: row.worktreeId, sessionId: row.sessionId, tabId: row.tabId }
    const layout = store.getState()
    if (state.screens[screen].tabs.length === 0) {
      layout.showChat(ref)
    } else {
      layout.fillTab(screen, activeIndex, ref)
    }
  }
  const workspaceName = tab ? (catalog.workspaceName(tab.worktreeId)?.name ?? null) : null
  return (
    <div
      data-layout-cell={screen + 1}
      data-layout-cell-state={
        showPicker ? (empty ? 'empty-tab' : 'empty') : (resolved?.status ?? 'chat')
      }
      aria-label={label || undefined}
      className="group/layout-cell relative flex min-h-0 min-w-0 flex-col overflow-hidden border-l border-border bg-(--chat-pane) first:border-l-0"
      style={{ gridColumn: column, gridRow: 2 }}
      onPointerDownCapture={() => store.getState().focusPane(screen)}
      onFocusCapture={() => store.getState().focusPane(screen)}
    >
      {showPicker ? (
        <LayoutChatPicker rows={rows} windowOf={columnOf} onPick={pick} numberedScreens={!single} />
      ) : resolved?.status === 'missing' && loading ? (
        <p
          className="px-4 pt-4 text-sm text-muted-foreground"
          role="status"
          data-layout-chat-loading=""
        >
          {t('components.layoutPage.chatLoadingLong', 'Loading chat…')}
        </p>
      ) : resolved?.status === 'missing' ? (
        <div
          className="flex flex-col items-start gap-3 px-4 pt-4 text-sm text-muted-foreground"
          role="status"
          data-layout-chat-unavailable=""
        >
          <p>
            {workspaceName
              ? t(
                  'components.layoutPage.chatNotAvailableNamed',
                  'Chat not available ({{name}}). It was closed or its workspace is gone. Nothing was deleted.',
                  { name: workspaceName }
                )
              : t(
                  'components.layoutPage.chatNotAvailable',
                  'Chat not available. It was closed or its workspace is gone. Nothing was deleted.'
                )}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-layout-remove-tab=""
            onClick={() => store.getState().closeTab(screen, activeIndex)}
          >
            {t('components.layoutPage.removeUnavailable', 'Remove this tab')}
          </Button>
        </div>
      ) : resolved?.status === 'ready' ? (
        <PaneCard className="min-h-0 flex-1">
          <LayoutChatView
            key={resolved.tab.entityId}
            tab={resolved.tab}
            agent={resolved.agent}
            isFocused={state.focusedIndex === screen}
          />
        </PaneCard>
      ) : null}
    </div>
  )
}
