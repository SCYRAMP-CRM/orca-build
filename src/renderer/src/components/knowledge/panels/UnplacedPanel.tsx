import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useKnowledge, useKnowledgeState } from '../KnowledgeContext'
import type { Card } from '../knowledge-types'
import { Heading, PanelFrame } from './PanelFrame'

/** What has no place yet: in a tree from blank everything not used, in "Mine" what is new in Main. */
export function UnplacedPanel({
  onCarry
}: {
  onCarry: (card: Card, x: number, y: number) => void
}): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const { structure, structures, data, rows, placing } = useKnowledgeState()
  const [q, setQ] = useState('')
  const [list, setList] = useState<{ cards: Card[]; total: number; next: string | null } | null>(
    null
  )
  const blank = structures.find((one) => one.id === structure)?.kind === 'blank'
  const press = useRef<{ card: Card; x: number; y: number; timer: number } | null>(null)

  useEffect(() => {
    let live = true
    session
      .request('tree.unplaced', { structure, q, limit: 100 })
      .then((answer) => (live ? setList(answer) : undefined))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [session, structure, q, data, rows])

  const title = blank
    ? t('web.knowledge.notPlaced', 'Not placed yet')
    : t('web.knowledge.newInMain', 'New in Main, not placed by you')
  function letGo(): void {
    window.clearTimeout(press.current?.timer)
    press.current = null
  }

  return (
    <PanelFrame title={list ? `${title} ${list.total}` : title}>
      <p className="knowledge-dim text-xs">
        {blank
          ? t(
              'web.knowledge.dragHint',
              'Drag a name into the tree, or press it and then its place.'
            )
          : t(
              'web.knowledge.newHint',
              'They stand where Main has them. Move one, or say it is fine.'
            )}
      </p>
      {blank || (list?.total ?? 0) > 12 ? (
        <input
          value={q}
          aria-label={t('web.knowledge.findOnly', 'Find a node')}
          placeholder={t('web.knowledge.findOnly', 'Find a node')}
          className="knowledge-field h-9 w-full rounded-md px-3 text-sm"
          onChange={(event) => setQ(event.target.value)}
        />
      ) : null}
      <ul className="space-y-2">
        {list?.cards.map((card) => (
          <li key={card.id} className="flex items-center gap-2">
            <button
              type="button"
              className="knowledge-chip"
              aria-pressed={placing?.kind === 'move' && placing.card.id === card.id}
              onClick={() =>
                blank
                  ? session.store.roots.length === 0
                    ? void session.move(card, { parent: null, after: undefined })
                    : session.place({ kind: 'move', card })
                  : void session.jump(card.id, false)
              }
              onPointerDown={(event) => {
                const { clientX: x, clientY: y } = event
                const timer =
                  event.pointerType === 'touch'
                    ? window.setTimeout(() => {
                        press.current = null
                        onCarry(card, x, y)
                      }, 380)
                    : 0
                press.current = { card, x, y, timer }
              }}
              onPointerMove={(event) => {
                const down = press.current
                if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 6) {
                  letGo()
                  if (event.pointerType !== 'touch') {
                    event.currentTarget.releasePointerCapture(event.pointerId)
                    onCarry(card, event.clientX, event.clientY)
                  }
                }
              }}
              onPointerUp={letGo}
              onPointerCancel={letGo}
            >
              <span className="truncate">{card.name}</span>
            </button>
            {blank ? null : (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() =>
                  void session.apply(async () => {
                    await session.request('node.fine', { structure, id: card.id })
                    return { change: 0 }
                  }, null)
                }
              >
                {t('web.knowledge.fine', 'Fine here')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {list?.next ? (
        <p className="knowledge-dim text-xs">
          {t('web.knowledge.typeForMore', 'Type a name to find the others.')}
        </p>
      ) : null}
      {blank ? <BranchPicker /> : null}
      {!blank && (list?.total ?? 0) > 1 ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            void session.apply(async () => {
              await session.request('node.fine', { structure, all: true })
              return { change: 0 }
            }, null)
          }
        >
          {t('web.knowledge.allFine', 'All fine where they are')}
        </Button>
      ) : null}
    </PanelFrame>
  )
}

function BranchPicker(): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const [cards, setCards] = useState<Card[] | null>(null)
  if (cards === null) {
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() =>
          void session
            .request('tree.open', { structure: 'main', node: null, depth: 2 })
            .then((answer) => setCards(answer.cards.filter((card) => card.children > 0)))
            .catch(() => undefined)
        }
      >
        {t('web.knowledge.takeBranch', 'Take a branch from Main')}
      </Button>
    )
  }
  return (
    <div>
      <Heading text={t('web.knowledge.whichBranch', 'Which branch?')} />
      <div className="space-y-2">
        {cards.map((card) => (
          <Button
            key={card.id}
            type="button"
            variant="outline"
            size="sm"
            className="w-full justify-between"
            onClick={() => {
              setCards(null)
              void session.takeBranch(card.id)
            }}
          >
            <span className="truncate">{card.name}</span>
            <span className="knowledge-dim text-xs">{card.below + 1}</span>
          </Button>
        ))}
      </div>
    </div>
  )
}
