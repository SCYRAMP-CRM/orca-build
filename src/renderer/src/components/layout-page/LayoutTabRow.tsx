import { useEffect, useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { getTabRootStateClasses } from '../tab-bar/strip/drop-indicator'
import { BotChatStatusSlot } from '../bots/BotChatOriginIcon'
import type { LayoutPaneRef, LayoutTab } from './layout-model'
import { useLayoutTabInfo } from './use-layout-tab-info'

export const LAYOUT_TAB_DRAG_TYPE = 'application/x-orca-layout-tab'

/** One tab as the row draws it: where it sits in the layout (screen, index) and what it points at. */
export type LayoutRowEntry = { screen: number; index: number; tab: LayoutTab }

export type LayoutTabRowActions = {
  activate: (entry: LayoutRowEntry) => void
  close: (entry: LayoutRowEntry) => void
  /** -1: the screen last used (the phone row has no screen of its own). */
  add: (screen: number) => void
  move: (entry: LayoutRowEntry, toScreen: number, toIndex: number) => void
}

/**
 * The tab row of one screen (or, on a phone, of all screens in one row). A tab is only a pointer at a chat: closing it
 * takes it out of the layout and never touches the chat. Same look and keys as the workspace's own tabs: grays only,
 * arrow keys move between tabs, Delete closes, Alt+arrows reorder; the menu on a tab (right-click, long press, or
 * the menu key) does what a drag does, for touch and keyboards.
 */
export function LayoutTabRow({
  entries,
  activeKey,
  screenIndex,
  screenCount,
  actions,
  reserveLeft = false,
  reserveRight = false,
  readOnlyOrder = false
}: {
  entries: readonly LayoutRowEntry[]
  /** `${screen}:${index}` of the open tab, or null. */
  activeKey: string | null
  /** The screen this row belongs to (the phone row has none: -1). */
  screenIndex: number
  screenCount: number
  actions: LayoutTabRowActions
  reserveLeft?: boolean
  reserveRight?: boolean
  /** A phone row cannot reorder across screens; it keeps the saved screens as they are. */
  readOnlyOrder?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const listRef = useRef<HTMLDivElement>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  const phoneRow = screenIndex === -1
  // One tab is always in the Tab order (the open one, else the first) so the keyboard can reach the row.
  const firstKey = entries[0] ? `${entries[0].screen}:${entries[0].index}` : null
  const tabbableKey = entries.some((entry) => `${entry.screen}:${entry.index}` === activeKey)
    ? activeKey
    : firstKey

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [activeKey, entries.length])

  function focusTab(offset: number, from: HTMLElement): void {
    const tabs = [...(listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])]
    const at = tabs.indexOf(from)
    const next = tabs[(at + offset + tabs.length) % tabs.length]
    next?.focus()
  }

  return (
    <div
      data-layout-tab-row={screenIndex}
      className="flex h-(--app-header-height) min-w-0 shrink-0 items-stretch border-b border-sidebar-border bg-(--chat-pane)"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
    >
      {reserveLeft ? (
        <div className="shrink-0" style={{ width: 'var(--collapsed-sidebar-header-width)' }} />
      ) : null}
      <div
        ref={listRef}
        role="tablist"
        aria-label={t('components.layoutPage.tabsLabel', 'Chats on this screen')}
        aria-orientation="horizontal"
        className="scrollbar-none flex min-w-0 items-center gap-1 overflow-x-auto px-1.5"
        onDragOver={(event) => {
          if (readOnlyOrder || !event.dataTransfer.types.includes(LAYOUT_TAB_DRAG_TYPE)) {
            return
          }
          // Over the empty part of the row: the tab goes to the end.
          if (event.target === event.currentTarget) {
            event.preventDefault()
            setDropAt(entries.length)
          }
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDropAt(null)
          }
        }}
        onDrop={(event) => {
          const from = readDragged(event)
          setDropAt(null)
          if (!from || readOnlyOrder || event.target !== event.currentTarget) {
            return
          }
          event.preventDefault()
          actions.move(from, screenIndex, entries.length)
        }}
      >
        {entries.map((entry, position) => {
          const key = `${entry.screen}:${entry.index}`
          return (
            <LayoutTabButton
              key={
                entry.tab ? `${entry.tab.worktreeId}\u0000${entry.tab.sessionId}` : `empty:${key}`
              }
              entry={entry}
              position={position}
              active={key === activeKey}
              tabbable={key === tabbableKey}
              screenCount={screenCount}
              phoneRow={phoneRow}
              dropSide={dropAt === position ? 'before' : null}
              onDropAt={setDropAt}
              readOnlyOrder={readOnlyOrder}
              rowLength={entries.length}
              actions={actions}
              onArrow={focusTab}
            />
          )
        })}
      </div>
      <button
        type="button"
        data-layout-add-tab={screenIndex}
        aria-label={t('components.layoutPage.addTab', 'New tab')}
        title={t('components.layoutPage.addTab', 'New tab')}
        onClick={() => actions.add(screenIndex)}
        className="flex h-pill w-pill shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-pill-hover-bg hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-coarse:size-9"
      >
        <Plus className="size-3.5" aria-hidden />
      </button>
      <div className="min-w-0 flex-1" />
      {reserveRight ? <div className="shrink-0" style={{ width: 84 }} /> : null}
    </div>
  )
}

function readDragged(event: React.DragEvent): LayoutRowEntry | null {
  try {
    const raw = event.dataTransfer.getData(LAYOUT_TAB_DRAG_TYPE)
    const parsed = raw ? (JSON.parse(raw) as { screen: number; index: number }) : null
    return parsed ? { screen: parsed.screen, index: parsed.index, tab: null } : null
  } catch {
    return null
  }
}

function LayoutTabButton({
  entry,
  position,
  active,
  tabbable,
  screenCount,
  phoneRow,
  dropSide,
  onDropAt,
  readOnlyOrder,
  rowLength,
  actions,
  onArrow
}: {
  entry: LayoutRowEntry
  position: number
  active: boolean
  tabbable: boolean
  screenCount: number
  phoneRow: boolean
  dropSide: 'before' | null
  onDropAt: (position: number | null) => void
  readOnlyOrder: boolean
  rowLength: number
  actions: LayoutTabRowActions
  onArrow: (offset: number, from: HTMLElement) => void
}): React.JSX.Element {
  const t = useTranslate()
  const empty = entry.tab === null
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          role="tab"
          aria-selected={active}
          tabIndex={tabbable ? 0 : -1}
          data-layout-tab={empty ? 'empty' : 'chat'}
          data-layout-tab-screen={entry.screen}
          data-layout-tab-index={entry.index}
          draggable={!readOnlyOrder}
          onDragStart={(event) => {
            event.dataTransfer.setData(
              LAYOUT_TAB_DRAG_TYPE,
              JSON.stringify({ screen: entry.screen, index: entry.index })
            )
            event.dataTransfer.effectAllowed = 'move'
          }}
          onDragEnd={() => onDropAt(null)}
          onDragOver={(event) => {
            if (readOnlyOrder || !event.dataTransfer.types.includes(LAYOUT_TAB_DRAG_TYPE)) {
              return
            }
            event.preventDefault()
            onDropAt(position)
          }}
          onDrop={(event) => {
            const from = readDragged(event)
            onDropAt(null)
            if (!from || readOnlyOrder) {
              return
            }
            event.preventDefault()
            event.stopPropagation()
            actions.move(from, entry.screen, entry.index)
          }}
          onClick={() => actions.activate(entry)}
          onMouseDown={(event) => {
            if (event.button === 1) {
              event.preventDefault()
            }
          }}
          onMouseUp={(event) => {
            // A middle press closes the tab (out of the layout only).
            if (event.button === 1) {
              event.preventDefault()
              actions.close(entry)
            }
          }}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) {
              return
            }
            if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
              event.preventDefault()
              if (!readOnlyOrder) {
                const to = entry.index + (event.key === 'ArrowLeft' ? -1 : 1)
                if (to >= 0 && to < rowLength) {
                  actions.move(entry, entry.screen, to)
                }
              }
              return
            }
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              actions.activate(entry)
            } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
              event.preventDefault()
              onArrow(event.key === 'ArrowRight' ? 1 : -1, event.currentTarget)
            } else if (event.key === 'Delete') {
              event.preventDefault()
              actions.close(entry)
            }
          }}
          className={cn(
            'group relative flex h-pill min-w-0 max-w-56 shrink-0 cursor-pointer select-none items-center gap-1.5 px-2 text-xs pointer-coarse:h-9',
            getTabRootStateClasses(active),
            dropSide === 'before' &&
              "before:absolute before:inset-y-0 before:-left-[3px] before:w-[2px] before:rounded-full before:bg-foreground/60 before:content-['']"
          )}
        >
          {entry.tab ? (
            <LayoutTabLabel tab={entry.tab} />
          ) : (
            <span className="min-w-0 flex-1 truncate">
              {t('components.layoutPage.emptyTab', 'New tab')}
            </span>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label={t('components.layoutPage.closeTab', 'Remove tab from layout')}
            title={t(
              'components.layoutPage.closeTabHint',
              'Remove from layout (the chat keeps running)'
            )}
            onClick={(event) => {
              event.stopPropagation()
              actions.close(entry)
            }}
            className={cn(
              'flex size-4 shrink-0 items-center justify-center rounded-sm pointer-coarse:size-6',
              active
                ? 'text-muted-foreground hover:bg-muted hover:text-foreground'
                : 'pointer-events-none opacity-0 text-muted-foreground group-hover:pointer-events-auto group-hover:opacity-100 hover:bg-muted hover:text-foreground focus-visible:pointer-events-auto focus-visible:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100'
            )}
          >
            <X className="size-3" aria-hidden />
          </button>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        {!readOnlyOrder && entry.index > 0 ? (
          <ContextMenuItem onSelect={() => actions.move(entry, entry.screen, entry.index - 1)}>
            {t('components.layoutPage.moveLeft', 'Move left')}
          </ContextMenuItem>
        ) : null}
        {!readOnlyOrder && entry.index < rowLength - 1 ? (
          <ContextMenuItem onSelect={() => actions.move(entry, entry.screen, entry.index + 1)}>
            {t('components.layoutPage.moveRight', 'Move right')}
          </ContextMenuItem>
        ) : null}
        {!readOnlyOrder && !phoneRow && screenCount > 1
          ? Array.from({ length: screenCount }, (_, screen) =>
              screen === entry.screen ? null : (
                <ContextMenuItem
                  key={screen}
                  onSelect={() => actions.move(entry, screen, Number.MAX_SAFE_INTEGER)}
                >
                  {t('components.layoutPage.moveToScreen', 'Move to screen {{n}}', {
                    n: screen + 1
                  })}
                </ContextMenuItem>
              )
            )
          : null}
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => actions.close(entry)}>
          {t('components.layoutPage.closeTab', 'Remove tab from layout')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** The name and the sidebar's own mark (spinner while it replies, dot while it waits for the owner). */
function LayoutTabLabel({ tab }: { tab: LayoutPaneRef }): React.JSX.Element {
  const t = useTranslate()
  const info = useLayoutTabInfo(tab)
  const chat = info.chat
  const unavailable = info.status === 'missing'
  const spoken = [
    info.label,
    info.agentName,
    chat?.live === 'replying'
      ? t('bots.chats.replyingState', 'Replying')
      : chat?.live === 'needs-you'
        ? t('bots.chats.waiting', 'Waiting for you')
        : null
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <>
      {chat ? <BotChatStatusSlot chat={chat} className="size-3.5" iconClassName="size-3" /> : null}
      <span
        className={cn('min-w-0 flex-1 truncate', unavailable && 'italic text-muted-foreground')}
        title={info.agentName ? `${info.label} · ${info.agentName}` : info.label}
        aria-label={spoken}
      >
        {info.label}
        {info.agentName ? (
          <span className="ml-1 text-2xs text-muted-foreground">{info.agentName}</span>
        ) : null}
      </span>
    </>
  )
}
