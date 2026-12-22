import type { KeyboardEvent, MouseEvent, Ref } from 'react'
import { CloudIcon } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import {
  SECTIONS,
  comparisonGroups,
  sectionHref,
  type Section,
  type Walkthrough
} from './moving-parts-comparisons'
import { FIRST_AGENTIC_STEP } from './moving-parts-planned-steps'

type NavigationProps = {
  section: Section
  shortTitles: Record<Walkthrough, string>
  selectedLinkRef: Ref<HTMLAnchorElement>
  selectSection: (
    event: MouseEvent<HTMLAnchorElement>,
    selected: Section,
    moveFocus: boolean
  ) => void
  closeOnEscape: (event: KeyboardEvent) => void
  isDesktop: boolean
}

export function MovingPartsNavigation({
  section,
  shortTitles,
  selectedLinkRef,
  selectSection,
  closeOnEscape,
  isDesktop
}: NavigationProps): React.JSX.Element {
  const t = useTranslate()
  const agentic = t('web.movingParts.agenticMode', 'Agentic mode')
  return (
    <>
      <nav aria-label={t('web.movingParts.steps', 'Steps')}>
        <ol className="space-y-1">
          {SECTIONS.map((item) => {
            const selected = item === section
            return (
              <li key={item}>
                {item === FIRST_AGENTIC_STEP && (
                  <p className="mt-2 border-t border-border px-3 pt-3 pb-1 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
                    {agentic}
                  </p>
                )}
                <a
                  ref={selected ? selectedLinkRef : undefined}
                  href={sectionHref(item)}
                  aria-current={selected ? (item === 'main' ? 'page' : 'step') : undefined}
                  data-current={selected ? 'true' : undefined}
                  onClick={(event) => selectSection(event, item, !isDesktop)}
                  onKeyDown={closeOnEscape}
                  className="flex flex-col gap-0.5 rounded-md px-3 py-2.5 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2 data-[current=true]:bg-accent data-[current=true]:text-accent-foreground"
                >
                  {item !== 'main' && (
                    <span className="text-xs text-muted-foreground">
                      {t('web.movingParts.walkthroughStep', 'Step {{number}}', { number: item })}
                    </span>
                  )}
                  {shortTitles[item]}
                </a>
              </li>
            )
          })}
        </ol>
      </nav>
      <nav
        aria-label={t('web.movingParts.christopherMode', 'Christopher mode')}
        className="mt-3 space-y-1 border-t border-border pt-3"
      >
        <p className="px-3 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
          {t('web.movingParts.christopherMode', 'Christopher mode')}
        </p>
        <a
          ref={section === 'storage' ? selectedLinkRef : undefined}
          href={sectionHref('storage')}
          aria-current={section === 'storage' ? 'page' : undefined}
          data-current={section === 'storage' ? 'true' : undefined}
          onClick={(event) => selectSection(event, 'storage', !isDesktop)}
          onKeyDown={closeOnEscape}
          className="flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring data-[current=true]:bg-accent data-[current=true]:font-medium"
        >
          <CloudIcon className="size-4" aria-hidden />
          {t('web.storage.title', 'Storage')}
        </a>
      </nav>
      {(section === 'main' || typeof section === 'object') && (
        <nav aria-label={agentic} className="mt-3 space-y-3 border-t border-border pt-3">
          <p className="px-3 text-sm font-semibold">{agentic}</p>
          {comparisonGroups.map((group) => (
            <div key={group.topics[0].id} className="space-y-1">
              <h3 className="px-3 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
                {group.label(t)}
              </h3>
              <ul className="space-y-1">
                {group.topics.map((topic) => (
                  <li key={topic.id}>
                    <a
                      ref={section === topic ? selectedLinkRef : undefined}
                      href={sectionHref(topic)}
                      aria-current={section === topic ? 'page' : undefined}
                      data-current={section === topic ? 'true' : undefined}
                      onClick={(event) => selectSection(event, topic, !isDesktop)}
                      onKeyDown={closeOnEscape}
                      className="block rounded-md px-3 py-2 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2 data-[current=true]:bg-accent data-[current=true]:font-medium data-[current=true]:text-accent-foreground"
                    >
                      {topic.title(t)}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      )}
    </>
  )
}
