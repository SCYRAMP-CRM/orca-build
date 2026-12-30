import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import './knowledge.css'
import { KnowledgeBox } from './KnowledgeBox'
import { KnowledgeContext, useKnowledge, useKnowledgeState } from './KnowledgeContext'
import { KnowledgeList } from './KnowledgeList'
import { FirstThing, Notice, Problem } from './KnowledgeNotices'
import { KnowledgeSession } from './knowledge-session'
import type { Panel } from './session-state'
import { KnowledgeToolbar } from './KnowledgeToolbar'
import type { KnowledgeCall } from './knowledge-types'
import { AddPanel } from './panels/AddPanel'
import { AnswerPanel } from './panels/AnswerPanel'
import { NodePanel } from './panels/NodePanel'
import { UnplacedPanel } from './panels/UnplacedPanel'
import { VersionsPanel } from './panels/VersionsPanel'
import { KnowledgeQuestions } from './questions/KnowledgeQuestions'
import { TreeStore } from './tree/tree-store'
import { forgetWidths, NODE_FONT } from './tree/tree-text'
import { TreeView } from './tree/tree-view'

export type KnowledgeAddress = { node: string | null; structure: string | null }

/** The knowledge tree. The tree is the page; everything else lies on it. */
export function KnowledgePage({
  call,
  address,
  onAddress,
  onSession
}: {
  call: KnowledgeCall
  address: KnowledgeAddress
  onAddress: (address: KnowledgeAddress) => void
  /** For the browser checks: they press nodes where the drawing says they are. */
  onSession?: (session: KnowledgeSession) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [session] = useState(() => {
    const store = new TreeStore({
      moved: t('web.knowledge.mark.moved', 'moved'),
      yours: t('web.knowledge.mark.yours', 'yours'),
      new: t('web.knowledge.mark.new', 'new, not placed'),
      inMain: (parent) => t('web.knowledge.mark.inMain', 'Main: {{name}}', { name: parent }),
      ghost: t('web.knowledge.mark.ghost', 'was here'),
      more: (count) => t('web.knowledge.moreNodes', '{{count}} more', { count })
    })
    return new KnowledgeSession(call, store, {
      moved: (name, to) =>
        to
          ? t('web.knowledge.movedTo', '{{name}} is now below {{to}}', { name, to })
          : t('web.knowledge.movedStart', '{{name}} moved', { name }),
      added: (name) => t('web.knowledge.addedNode', '{{name}} added', { name }),
      undone: t('web.knowledge.undone', 'Undone'),
      loop: t('web.knowledge.loop', 'A node cannot go below itself.'),
      failed: t('web.knowledge.failed', 'That did not work. Nothing was changed.'),
      wentBack: (count) =>
        t('web.knowledge.wentBack', 'Gone back, {{count}} nodes moved', {
          defaultValue_one: 'Gone back, {{count}} node moved',
          count
        }),
      taken: (count) =>
        t('web.knowledge.taken', '{{count}} nodes placed', {
          defaultValue_one: '{{count}} node placed',
          count
        })
    })
  })
  const first = useRef(address)

  useEffect(() => {
    onSession?.(session)
    void session.start(first.current)
    return () => session.close()
  }, [session, onSession])

  return (
    <KnowledgeContext.Provider value={session}>
      <KnowledgeScreen onAddress={onAddress} />
    </KnowledgeContext.Provider>
  )
}

function useSize(ref: React.RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight })
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) {
      return
    }
    const read = (): void => setSize({ width: box.clientWidth, height: box.clientHeight })
    read()
    const observer = new ResizeObserver(read)
    observer.observe(box)
    return () => observer.disconnect()
  }, [ref])
  return size
}

function KnowledgeScreen({
  onAddress
}: {
  onAddress: (address: KnowledgeAddress) => void
}): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const state = useKnowledgeState()
  const { panel, status, selected, structure } = state
  const page = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLInputElement>(null)
  const view = useRef<TreeView | null>(null)
  const { width, height } = useSize(page)
  const [tab, setTab] = useState<'tree' | 'list'>('tree')
  const [questions, setQuestions] = useState(false)
  const narrow = width < 700
  const showList = narrow && tab === 'list'
  const panelWidth = narrow ? 0 : width < 1000 ? 340 : 400
  const panelHeight = narrow ? Math.round(height * 0.62) : 0
  const open = panel !== null
  const sizes: React.CSSProperties & Record<`--kt-${string}`, string> = {
    '--kt-panel-width': `${panelWidth}px`,
    '--kt-panel-height': `${panelHeight}px`
  }
  // Beside a panel on the open fold the box would shrink to its icon, so the buttons go below it.
  const stacked = narrow || width - (open ? panelWidth : 0) < 660
  const barHeight = stacked ? 108 : 64
  const dropLabel = useEffectEvent(() => t('web.knowledge.dropHere', 'drop here'))

  useEffect(() => {
    if (!canvas.current) {
      return
    }
    const made = new TreeView(canvas.current, session.store, dropLabel(), {
      press: (node) => {
        list.current?.focus({ preventScroll: true })
        void session.press(node)
      },
      toggle: (node) => void session.toggle(node),
      more: (node) => void session.more(node),
      drop: (card, to) => void session.move(card, to),
      settled: () => void session.fetchAhead().catch(() => undefined),
      empty: () => list.current?.focus({ preventScroll: true })
    })
    view.current = made
    session.attach(made)
    void made.relayout()
    // The names are measured with the page's own font; before it is there the boxes would be a little off.
    void document.fonts.load(NODE_FONT).then(() => {
      forgetWidths()
      session.store.describeAll()
      void made.relayout()
    })
    const theme = new MutationObserver(() => made.recolor())
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style']
    })
    return () => {
      theme.disconnect()
      session.attach(null)
      made.close()
      view.current = null
    }
  }, [session])

  useLayoutEffect(() => {
    view.current?.setInset({
      top: barHeight,
      right: open && !narrow ? panelWidth : 0,
      bottom: open && narrow ? panelHeight : 0,
      left: 0
    })
    const { selected: chosen, panel: now } = session.snapshot()
    if (open && chosen && now?.kind === 'node') {
      view.current?.reach(chosen)
    }
  }, [open, narrow, panelWidth, panelHeight, barHeight, session])

  useEffect(() => {
    if (status === 'ready') {
      onAddress({ node: selected, structure })
    }
  }, [status, selected, structure, onAddress])

  const closeQuestions = (): void => {
    setQuestions(false)
    list.current?.focus({ preventScroll: true })
  }

  // On the window: after a drag or a press on a button the focus may be nowhere on the page.
  const onKeyDown = useEffectEvent((event: KeyboardEvent): void => {
    if (event.defaultPrevented) {
      return
    }
    const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea')
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !typing) {
      event.preventDefault()
      void session.undo()
    } else if (event.key === 'Escape' && !typing) {
      if (questions) {
        event.preventDefault()
        closeQuestions()
      } else if (state.placing) {
        event.preventDefault()
        session.place(null)
      } else if (open) {
        event.preventDefault()
        session.openPanel(null)
        list.current?.focus({ preventScroll: true })
      }
    }
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent): void => onKeyDown(event)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])

  return (
    <div ref={page} className="knowledge-page relative h-full w-full overflow-hidden" style={sizes}>
      <h1 className="sr-only">{t('web.routes.knowledge', 'Knowledge')}</h1>
      <div
        className="absolute inset-x-0"
        style={{ top: showList ? barHeight : 0, bottom: narrow ? 48 : 0 }}
      >
        <KnowledgeList
          hidden={!showList}
          listRef={list}
          onKeyboard={(on) => {
            view.current?.setKeyboard(on)
            const { selected: chosen } = session.snapshot()
            if (on && chosen) {
              view.current?.reach(chosen)
            }
          }}
          onFind={() => box.current?.focus()}
          onMove={(node) => {
            session.place({ kind: 'move', card: node.card })
            box.current?.focus()
          }}
          onZoom={(by) => (by === null ? view.current?.fit() : view.current?.zoom(by))}
        />
        <canvas
          ref={canvas}
          aria-hidden
          className="knowledge-canvas"
          style={{ visibility: showList ? 'hidden' : 'visible' }}
        />
      </div>
      <div
        className={cn(
          'pointer-events-none absolute top-0 left-0 z-10 flex gap-2 p-3',
          stacked ? 'right-0 flex-col' : 'items-center'
        )}
        style={narrow ? undefined : { right: open ? panelWidth : 0 }}
      >
        <div className={cn('pointer-events-auto w-full', !stacked && 'max-w-sm')}>
          <KnowledgeBox inputRef={box} />
        </div>
        <div className="pointer-events-auto">
          <KnowledgeToolbar
            narrow={narrow}
            onFit={() => view.current?.fit()}
            onQuestions={() => setQuestions(true)}
          />
        </div>
      </div>
      {status === 'problem' ? <Problem /> : null}
      {status === 'ready' && state.empty ? (
        <FirstThing right={open ? panelWidth : 0} bottom={open ? panelHeight : 0} />
      ) : null}
      <Notice />
      {panel ? (
        <div className={cn('knowledge-panel', narrow && 'knowledge-panel-low')}>
          <PanelOf panel={panel} onCarry={(card, x, y) => view.current?.carry(card, x, y)} />
        </div>
      ) : null}
      {questions && state.owner ? (
        <KnowledgeQuestions
          onClose={closeQuestions}
          onOpen={(node) => {
            closeQuestions()
            void session.jump(node)
          }}
        />
      ) : null}
      {narrow ? (
        <div
          role="group"
          aria-label={t('web.knowledge.show', 'Show')}
          className="knowledge-switch absolute inset-x-0 bottom-0 z-10 flex h-12"
          hidden={open || questions}
        >
          {(['tree', 'list'] as const).map((one) => (
            <button
              key={one}
              type="button"
              aria-pressed={tab === one}
              className={cn('flex-1 text-sm', tab === one ? 'font-semibold' : 'knowledge-dim')}
              onClick={() => setTab(one)}
            >
              {one === 'tree'
                ? t('web.knowledge.tabTree', 'Tree')
                : t('web.knowledge.tabList', 'List')}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function PanelOf({
  panel,
  onCarry
}: {
  panel: Panel
  onCarry: React.ComponentProps<typeof UnplacedPanel>['onCarry']
}): React.JSX.Element {
  switch (panel.kind) {
    case 'node':
      return <NodePanel key={panel.id} id={panel.id} />
    case 'answer':
      return <AnswerPanel q={panel.q} answer={panel.answer} />
    case 'add':
      return <AddPanel text={panel.text} check={panel.check} fact={panel.fact} />
    case 'versions':
      return <VersionsPanel />
    default:
      return <UnplacedPanel onCarry={onCarry} />
  }
}
