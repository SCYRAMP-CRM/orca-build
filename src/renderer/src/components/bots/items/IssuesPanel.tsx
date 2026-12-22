// The right sidebar's Issues panel: one chat's issues (Ctrl+L) or every bot's (Alt+G), on the chat's
// own background, in the sidebar or maximized over the window.
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Maximize2, Minimize2, X } from 'lucide-react'
import {
  isPairedWebClientWindow,
  shouldRenderDesktopWindowChrome
} from '@/app-shell/chrome/desktop-window-chrome'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { useNativeChatAppearanceStyle } from '@/components/native-chat/appearance/native-chat-appearance-style'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useNow } from '@/lib/window-activity/use-now'
import { useAppStore } from '@/store'
import { useScopeIssues } from './issues-panel-items'
import { ISSUES_VIEWS, issuesViewOf, sortIssues, type IssuesView } from './issues-panel-model'
import {
  closeIssuesPanel,
  updateIssuesPanel,
  useIssuesPanel,
  type IssuesPanelState,
  type IssuesScope
} from './issues-panel-state'
import { isOpenBotItemStatus } from '../../../../../shared/bots/bot-items'
import { IssuesPanelIssue } from './IssuesPanelIssue'
import { IssuesPanelList } from './IssuesPanelList'

export default function IssuesPanel(): React.JSX.Element | null {
  const panel = useIssuesPanel()
  return panel.scope ? (
    // Another scope is another list: nothing read for the last one is kept on screen.
    <ScopedIssuesPanel key={scopeKey(panel.scope)} scope={panel.scope} panel={panel} />
  ) : null
}

function scopeKey(scope: IssuesScope): string {
  return scope.kind === 'bot'
    ? `bot:${scope.botKey}`
    : scope.kind === 'floor'
      ? `floor:${scope.repoId}`
      : 'lead'
}

/** Keys that act only while the focus is in the panel, never while typing. */
function typingTarget(target: EventTarget): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches('input, textarea, select'))
  )
}

function ScopedIssuesPanel({
  scope,
  panel
}: {
  scope: IssuesScope
  panel: IssuesPanelState
}): React.JSX.Element {
  const t = useTranslate()
  const now = useNow(60_000)
  const settings = useAppStore((s) => s.settings)
  const appearance = useNativeChatAppearanceStyle(settings)
  const issues = useScopeIssues(scope, now)
  const root = useRef<HTMLDivElement | null>(null)

  const open = issues.rows.filter((row) => isOpenBotItemStatus(row.item.status))
  const viewCounts = Object.fromEntries(
    ISSUES_VIEWS.map((view) => [view, open.filter((row) => issuesViewOf(row.item) === view).length])
  ) as Record<IssuesView, number>
  const view = panel.view ?? (viewCounts.others > 0 ? 'others' : 'bot')
  const list = sortIssues(
    issues.rows.filter((row) => issuesViewOf(row.item) === view),
    panel.filter
  )
  // The issue on screen stays it even once a change moves it out of the list, so a reply is not
  // swapped out from under the person typing it.
  const picked = panel.selected
  const selected =
    (picked &&
      issues.rows.find((row) => row.botKey === picked.botKey && row.item.uid === picked.uid)) ||
    list[0] ||
    null
  const index = selected ? list.indexOf(selected) : -1
  const tab = selected ? panel.tab : 'issues'

  const selectedBotKey = selected?.botKey
  const selectedUid = selected?.item.uid
  useEffect(() => {
    // Pinned once shown, so newer activity re-ordering the list does not swap the issue being read.
    if (!picked && !issues.loading && selectedBotKey && selectedUid) {
      updateIssuesPanel({ selected: { botKey: selectedBotKey, uid: selectedUid } })
    }
  }, [picked, issues.loading, selectedBotKey, selectedUid])

  useEffect(() => {
    if (panel.maximized) {
      root.current?.focus({ preventScroll: true })
    }
  }, [panel.maximized])

  const step = (direction: 1 | -1): void => {
    const next = list[index + direction]
    if (next) {
      updateIssuesPanel({
        selected: { botKey: next.botKey, uid: next.item.uid },
        diagram: false
      })
    }
  }
  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
      return
    }
    if (typingTarget(event.target) || panel.replying) {
      return
    }
    const key = event.key.toLowerCase()
    if (key === 'escape' && panel.maximized) {
      updateIssuesPanel({ maximized: false })
    } else if (key === 'm') {
      updateIssuesPanel({ maximized: !panel.maximized })
    } else if (key === 'g' && selected) {
      updateIssuesPanel({ diagram: !panel.diagram, tab: 'issue' })
    } else if (key === 'arrowdown') {
      step(1)
    } else if (key === 'arrowup') {
      step(-1)
    } else {
      return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  const title =
    scope.kind === 'lead'
      ? t('bots.issues.lead', 'Lead')
      : scope.name || t('bots.issues.floor', 'Floor')
  const covers =
    scope.kind === 'lead'
      ? t('bots.issues.coversAll', 'everything')
      : scope.kind === 'bot'
        ? t('bots.issues.coversBot', 'only this bot')
        : t('bots.issues.coversFloor', 'only this floor')
  // The Windows and Linux window buttons sit over the maximized panel's top right corner.
  const underWindowButtons =
    panel.maximized &&
    shouldRenderDesktopWindowChrome({
      platform: getRendererAppPlatform(),
      isWebClient: isPairedWebClientWindow()
    })

  const body = (
    <div
      ref={root}
      data-issues-panel=""
      data-native-chat-scheme={appearance.colorScheme}
      tabIndex={-1}
      style={appearance}
      className={cn(
        'native-chat-appearance @container/issues flex min-h-0 flex-col bg-chat-canvas text-chat-foreground outline-none',
        panel.maximized ? 'fixed inset-0 z-40 [-webkit-app-region:no-drag]' : 'flex-1'
      )}
      onKeyDown={onKeyDown}
    >
      <div
        className={cn(
          'flex shrink-0 items-center gap-2 border-b border-border px-3 py-1.5',
          underWindowButtons && 'pr-36'
        )}
      >
        <h2 className="min-w-0 flex-1 truncate text-sm">
          <span className="font-semibold">{title}</span>
          <span className="text-chat-foreground-faint"> · {covers}</span>
        </h2>
        <Button
          variant="ghost"
          size="xs"
          onClick={() => updateIssuesPanel({ maximized: !panel.maximized })}
        >
          {panel.maximized ? <Minimize2 /> : <Maximize2 />}
          {panel.maximized
            ? t('bots.issues.restore', 'Restore')
            : t('bots.issues.maximize', 'Maximize')}
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('bots.issues.close', 'Close issues')}
          onClick={closeIssuesPanel}
        >
          <X />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            'min-h-0 min-w-0 flex-1 flex-col @[720px]/issues:flex @[720px]/issues:w-80 @[720px]/issues:flex-none @[720px]/issues:border-r @[720px]/issues:border-border',
            tab === 'issues' ? 'flex' : 'hidden'
          )}
        >
          <IssuesPanelList
            scope={scope}
            view={view}
            viewCounts={viewCounts}
            counts={issues.counts}
            filter={panel.filter}
            rows={list}
            selected={selected}
            loading={issues.loading}
            failed={issues.failed}
            onRetry={issues.retry}
            moreDone={issues.moreDone}
          />
        </div>
        <div
          className={cn(
            'min-h-0 min-w-0 flex-1 flex-col @[720px]/issues:flex',
            tab === 'issue' ? 'flex' : 'hidden'
          )}
        >
          <IssuesPanelIssue
            row={selected}
            position={index >= 0 ? { index: index + 1, total: list.length } : null}
            diagram={panel.diagram}
            replying={panel.replying}
            now={now}
          />
        </div>
      </div>
      <div className="grid shrink-0 grid-cols-2 border-t border-border @[720px]/issues:hidden">
        {(['issues', 'issue'] as const).map((entry) => (
          <button
            key={entry}
            type="button"
            aria-pressed={tab === entry}
            disabled={entry === 'issue' && !selected}
            className={cn(
              'py-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50',
              tab === entry ? 'bg-accent' : 'text-chat-foreground-faint'
            )}
            onClick={() => updateIssuesPanel({ tab: entry, replying: false })}
          >
            {entry === 'issues'
              ? t('bots.issues.tabList', 'Issues')
              : t('bots.issues.issue', 'Issue')}
          </button>
        ))}
      </div>
    </div>
  )

  return (
    <>
      {issues.readers}
      {panel.maximized ? createPortal(body, document.body) : body}
    </>
  )
}
