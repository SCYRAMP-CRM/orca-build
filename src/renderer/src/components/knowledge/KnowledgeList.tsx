import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useKnowledge, useKnowledgeState } from './KnowledgeContext'
import { listKey } from './list-keys'
import { nameOf, type TreeNode } from './tree/tree-node'

/**
 * The tree as a real list. On a phone it is the second tab; everywhere else it lies unseen behind the drawing, takes
 * the keyboard and is what a screen reader reads. Only the rows in sight exist.
 */
export function KnowledgeList({
  hidden,
  listRef,
  onKeyboard,
  onFind,
  onMove,
  onZoom
}: {
  hidden: boolean
  listRef: React.RefObject<HTMLDivElement | null>
  onKeyboard: (on: boolean) => void
  onFind: () => void
  onMove: (node: TreeNode) => void
  onZoom: (by: number | null) => void
}): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const { rows: revision, selected, differences } = useKnowledgeState()
  const rowHeight = hidden ? 30 : 46
  const [top, setTop] = useState(0)
  const [height, setHeight] = useState(600)
  const typed = useRef({ text: '', at: 0 })
  // The store is changed in place; `revision` says when to read it again.
  const rows = useMemo(() => (revision >= 0 ? session.store.shown() : []), [session, revision])
  const chosen = rows.findIndex((row) => row.node.key === selected)
  const from = Math.max(0, Math.floor(top / rowHeight) - 6)
  const to = Math.min(rows.length, Math.ceil((top + height) / rowHeight) + 6)
  const inView = rows.slice(from, to).map((row, i) => ({ ...row, index: from + i }))
  // The chosen row always exists: the screen reader is told to look at it.
  if (chosen !== -1 && (chosen < from || chosen >= to)) {
    inView.push({ ...rows[chosen], index: chosen })
  }

  useEffect(() => {
    const box = listRef.current
    if (!box) {
      return
    }
    const observer = new ResizeObserver(() => setHeight(box.clientHeight))
    observer.observe(box)
    return () => observer.disconnect()
  }, [listRef])

  useLayoutEffect(() => {
    const box = listRef.current
    if (!box || chosen === -1) {
      return
    }
    const at = chosen * rowHeight
    if (at < box.scrollTop) {
      box.scrollTop = at
    } else if (at + rowHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = at + rowHeight - box.clientHeight
    }
  }, [chosen, rowHeight, listRef])

  function onKeyDown(event: React.KeyboardEvent): void {
    const action = listKey(event.nativeEvent, rows, chosen, typed.current)
    if (!action) {
      return
    }
    event.preventDefault()
    onKeyboard(true)
    if (action.do === 'choose') {
      session.choose(action.node.card.id, false)
    } else if (action.do === 'toggle') {
      void session.toggle(action.node)
    } else if (action.do === 'press') {
      void (action.node.kind === 'more' ? session.more(action.node) : session.press(action.node))
    } else if (action.do === 'openAll') {
      void session.openAll(action.node)
    } else if (action.do === 'move') {
      onMove(action.node)
    } else if (action.do === 'find') {
      onFind()
    } else if (action.do === 'zoom') {
      onZoom(action.by)
    } else {
      session.openPanel(null)
    }
  }

  return (
    <div
      ref={listRef}
      role="tree"
      tabIndex={0}
      aria-label={t('web.knowledge.tree', 'Knowledge tree')}
      aria-activedescendant={
        chosen !== -1 ? `knowledge-row-${rows[chosen].node.handle}` : undefined
      }
      className={cn('knowledge-list scrollbar-sleek', hidden && 'knowledge-list-behind')}
      onScroll={(event) => setTop(event.currentTarget.scrollTop)}
      onKeyDown={onKeyDown}
      onBlur={() => onKeyboard(false)}
    >
      <div role="presentation" className="relative" style={{ height: rows.length * rowHeight }}>
        {inView.map(({ node, level, at, of, index }) => {
          const { mark } = node.card
          return (
            <div
              key={node.key}
              id={`knowledge-row-${node.handle}`}
              role="treeitem"
              aria-level={level}
              aria-posinset={at}
              aria-setsize={of}
              aria-selected={node.key === selected}
              aria-expanded={node.card.children > 0 ? node.open : undefined}
              className={cn('knowledge-row', node.key === selected && 'knowledge-row-chosen')}
              style={{
                top: index * rowHeight,
                height: rowHeight,
                paddingLeft: 12 + Math.min(level - 1, 12) * 18
              }}
              onClick={() => void (node.kind === 'more' ? session.more(node) : session.press(node))}
            >
              <span className="truncate">{nameOf(node.card)}</span>
              {node.word ? (
                <span
                  className="shrink-0 text-xs"
                  data-mark={differences ? (mark ?? undefined) : undefined}
                >
                  {node.word}
                </span>
              ) : null}
              {node.badge ? (
                <span className="knowledge-dim shrink-0 text-xs">{node.badge}</span>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
