import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { dateAndTime } from '../knowledge-dates'
import { useKnowledge, useKnowledgeState } from '../KnowledgeContext'
import type { Version } from '../knowledge-types'
import { saidBy } from './FactList'
import { PanelFrame } from './PanelFrame'

export function VersionsPanel(): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const session = useKnowledge()
  const { structure, structures, at, since, data, owner } = useKnowledgeState()
  const [versions, setVersions] = useState<Version[] | null>(null)
  const name = structures.find((one) => one.id === structure)?.name ?? ''

  useEffect(() => {
    let live = true
    session
      .request('version.list', { structure })
      .then((answer) => (live ? setVersions(answer.versions) : undefined))
      .catch(() => (live ? setVersions([]) : undefined))
    return () => {
      live = false
    }
  }, [session, structure, data])

  return (
    <PanelFrame title={t('web.knowledge.versionsOf', 'Versions of {{name}}', { name })}>
      {owner && at === null ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            void session.apply(async () => {
              await session.request('version.save', {
                structure,
                title: t('web.knowledge.savedByYou', 'Kept by you')
              })
              setVersions((await session.request('version.list', { structure })).versions)
              return { change: 0 }
            }, null)
          }
        >
          {t('web.knowledge.keepVersion', 'Keep today as a version')}
        </Button>
      ) : null}
      {versions?.length === 0 ? (
        <p className="knowledge-dim">{t('web.knowledge.noVersions', 'No versions yet.')}</p>
      ) : null}
      <ul className="space-y-3">
        {versions?.map((version) => {
          const looking = at?.id === version.id
          return (
            <li key={version.id} className="knowledge-box space-y-1 p-3">
              <p className="font-medium">{version.title}</p>
              <p className="knowledge-dim text-xs">
                {dateAndTime(version.at, locale)}, {saidBy(t, version.by, owner)}
              </p>
              {version.why ? <p>{version.why}</p> : null}
              {looking && since ? (
                <p className="knowledge-dim text-xs">
                  {t('web.knowledge.sinceThen', 'Since then: {{moved}} moved, {{added}} added.', {
                    moved: since.moved.length,
                    added: since.added.length
                  })}{' '}
                  {since.moved
                    .slice(0, 3)
                    .map((one) => one.name)
                    .join(', ')}
                </p>
              ) : null}
              <div className="flex gap-2 pt-1">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  aria-pressed={looking}
                  onClick={() => void session.look(looking ? null : version)}
                >
                  {looking
                    ? t('web.knowledge.backToNow', 'Back to now')
                    : t('web.knowledge.look', 'Look')}
                </Button>
                {owner ? (
                  <Button
                    type="button"
                    size="xs"
                    variant={looking ? 'default' : 'ghost'}
                    onClick={() => void session.goBack(version)}
                  >
                    {t('web.knowledge.goBack', 'Go back to this')}
                  </Button>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
      <p className="knowledge-dim text-xs">
        {t(
          'web.knowledge.versionsNote',
          'Going back moves nodes only. Texts, facts and files added since then stay.'
        )}
      </p>
    </PanelFrame>
  )
}
