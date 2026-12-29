import { EllipsisIcon, Undo2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useKnowledge, useKnowledgeState } from './KnowledgeContext'
import { useOpenQuestions } from './questions/use-questions'

/** Main, Mine, Differences; what is not placed yet; undo; and the rest behind one button. */
export function KnowledgeToolbar({
  narrow,
  onFit,
  onQuestions
}: {
  narrow: boolean
  onFit: () => void
  onQuestions: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const session = useKnowledge()
  const { structures, structure, differences, undoable, panel, at, owner } = useKnowledgeState()
  const asked = useOpenQuestions()
  const now = structures.find((one) => one.id === structure)
  const personal = structures.filter((one) => one.kind !== 'main')
  const mine = now && now.kind !== 'main' ? now : personal[0]
  const waiting = now && now.kind !== 'main' ? now.notPlaced : 0
  const questionsLabel =
    asked > 0
      ? t('web.knowledge.questions.button', 'Questions {{count}}', { count: asked })
      : t('web.knowledge.questions.title', 'Questions')
  const tab = (label: string, on: boolean, go: () => void): React.JSX.Element => (
    <button type="button" className="knowledge-tab" aria-pressed={on} onClick={go}>
      {label}
    </button>
  )
  return (
    <div className="flex items-center gap-2">
      {mine ? (
        <div
          role="group"
          aria-label={t('web.knowledge.structure', 'Structure')}
          className="knowledge-tabs"
        >
          {tab(
            t('web.knowledge.main', 'Main'),
            structure === 'main',
            () => void session.use('main', false)
          )}
          {tab(
            mine.kind === 'blank' ? mine.name : t('web.knowledge.mine', 'Mine'),
            structure !== 'main' && !differences,
            () => void session.use(mine.id, false)
          )}
          {tab(
            t('web.knowledge.differences', 'Differences'),
            differences,
            () => void session.use(mine.id, true)
          )}
        </div>
      ) : null}
      {waiting > 0 && at === null && !narrow ? (
        <button
          type="button"
          className="knowledge-tab"
          aria-pressed={panel?.kind === 'unplaced'}
          onClick={() =>
            session.openPanel(panel?.kind === 'unplaced' ? null : { kind: 'unplaced' })
          }
        >
          {t('web.knowledge.notPlacedCount', 'Not placed {{count}}', { count: waiting })}
        </button>
      ) : null}
      {owner && !narrow ? (
        <button type="button" className="knowledge-tab" onClick={onQuestions}>
          {questionsLabel}
        </button>
      ) : null}
      {undoable > 0 && !narrow ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('web.knowledge.undo', 'Undo')}
          onClick={() => void session.undo()}
        >
          <Undo2Icon aria-hidden />
        </Button>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('web.knowledge.more', 'More')}
          >
            <EllipsisIcon aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => session.openPanel({ kind: 'versions' })}>
            {t('web.knowledge.versions', 'Versions')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onFit}>
            {t('web.knowledge.wholeTree', 'Whole tree')}
          </DropdownMenuItem>
          {waiting > 0 && narrow ? (
            <DropdownMenuItem onSelect={() => session.openPanel({ kind: 'unplaced' })}>
              {t('web.knowledge.notPlacedCount', 'Not placed {{count}}', { count: waiting })}
            </DropdownMenuItem>
          ) : null}
          {owner && narrow ? (
            <DropdownMenuItem onSelect={onQuestions}>{questionsLabel}</DropdownMenuItem>
          ) : null}
          {undoable > 0 && narrow ? (
            <DropdownMenuItem onSelect={() => void session.undo()}>
              {t('web.knowledge.undo', 'Undo')}
            </DropdownMenuItem>
          ) : null}
          {personal.length > 1 ? <DropdownMenuSeparator /> : null}
          {personal.length > 1
            ? personal.map((one) => (
                <DropdownMenuItem
                  key={one.id}
                  disabled={one.id === structure}
                  onSelect={() => void session.use(one.id, false)}
                >
                  {one.name}
                </DropdownMenuItem>
              ))
            : null}
          {owner ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => void session.startBlank(t('web.knowledge.fromBlankName', 'My own'))}
              >
                {t('web.knowledge.fromBlank', 'Start from blank')}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
