import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { ArrowLeftIcon, ArrowRightIcon, PanelRightIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  comparisonTopics,
  sectionNavigation,
  readSection,
  sectionHref,
  type Walkthrough,
  type Section
} from './moving-parts-comparisons'
import { MovingPartsNavigation } from './MovingPartsNavigation'
import { MovingPartsComparison } from './MovingPartsComparison'
import { MovingPartsOverview } from './MovingPartsOverview'
import { MovingPartsStepTabs } from './MovingPartsStepTabs'
import {
  FIRST_AGENTIC_STEP,
  plannedStepShortTitles,
  plannedStepTitles
} from './moving-parts-planned-steps'
import { GoogleDriveStorage } from './GoogleDriveStorage'

const presenceTopic = comparisonTopics.find((topic) => topic.id === 'presence')!

export function WebMovingParts(): React.JSX.Element {
  const t = useTranslate()
  const isDesktop = useMediaQuery('(min-width: 48rem)')
  const [section, setSection] = useState(readSection)
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const sidebarOpen = isDesktop ? desktopSidebarOpen : mobileSidebarOpen
  const sidebarId = useId()
  const headingId = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const selectedLinkRef = useRef<HTMLAnchorElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusHeading = useRef(false)
  const focusSidebar = useRef(false)
  const titles: Record<Walkthrough, string> = {
    main: t('web.movingParts.overviewTitle', 'Operating modes'),
    1: t('web.movingParts.localPc', 'Local PC'),
    2: t('web.movingParts.crmTitle', 'SamCRM inside Orca'),
    3: t('web.movingParts.crmSubscriptionsTitle', 'CRM-managed subscription access'),
    4: t('web.movingParts.buildTestTitle', 'Install and test the Build on Shubham Alter'),
    ...plannedStepTitles(t)
  }
  const shortTitles: Record<Walkthrough, string> = {
    ...titles,
    main: t('web.movingParts.main', 'Main'),
    3: t('web.movingParts.crmSubscriptionsShort', 'CRM subscriptions'),
    4: t('web.movingParts.buildTestShort', 'Build test'),
    ...plannedStepShortTitles(t)
  }
  const isTopic = typeof section === 'object'
  const { index, previous, next } = sectionNavigation(section)
  const agentic = t('web.movingParts.agenticMode', 'Agentic mode')
  const pageTitle = isTopic
    ? section.title(t)
    : section === 'storage'
      ? t('web.movingParts.christopherMode', 'Christopher mode')
      : titles[section]
  const modeTitle =
    typeof section === 'number' && section < FIRST_AGENTIC_STEP
      ? t('web.movingParts.christopherMode', 'Christopher mode')
      : agentic

  useEffect(() => {
    const restoreSection = (): void => {
      const restored = readSection()
      const focused = document.activeElement
      const sidebarHasFocus = !isDesktop && sidebarRef.current?.contains(focused)
      if (restored !== section) {
        focusHeading.current = !!sidebarHasFocus || !!panelRef.current?.contains(focused)
        setSection(restored)
      } else if (sidebarHasFocus) {
        toggleRef.current?.focus()
      }
      setMobileSidebarOpen(false)
    }
    window.addEventListener('popstate', restoreSection)
    return () => window.removeEventListener('popstate', restoreSection)
  }, [isDesktop, section])

  useLayoutEffect(() => {
    scrollRef.current?.scrollTo(0, 0)
    if (focusHeading.current) {
      focusHeading.current = false
      headingRef.current?.focus({ preventScroll: true })
    }
  }, [section])

  useLayoutEffect(() => {
    if (sidebarOpen && focusSidebar.current) {
      focusSidebar.current = false
      selectedLinkRef.current?.focus()
    }
  }, [sidebarOpen])

  const toggleSidebar = (): void => {
    focusSidebar.current = !sidebarOpen
    if (isDesktop) {
      setDesktopSidebarOpen(!sidebarOpen)
    } else {
      setMobileSidebarOpen(!sidebarOpen)
    }
  }

  const closeOnEscape = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && sidebarOpen) {
      event.stopPropagation()
      toggleSidebar()
      toggleRef.current?.focus()
    }
  }

  const selectSection = (
    event: MouseEvent<HTMLAnchorElement>,
    selected: Section,
    moveFocus: boolean
  ): void => {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return
    }
    event.preventDefault()
    setMobileSidebarOpen(false)
    if (selected !== section) {
      focusHeading.current = moveFocus
      window.history.pushState(null, '', event.currentTarget.href)
      setSection(selected)
    } else if (moveFocus) {
      scrollRef.current?.scrollTo(0, 0)
      headingRef.current?.focus({ preventScroll: true })
    }
  }

  return (
    <div
      data-moving-parts-workspace=""
      className={cn(
        'grid h-full min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-background',
        isDesktop &&
          sidebarOpen &&
          'grid-cols-[minmax(0,1fr)_16rem] xl:grid-cols-[minmax(0,1fr)_20rem]'
      )}
    >
      <header className="col-span-full flex items-center gap-3 border-b border-border px-4 py-3 sm:px-6">
        <h1 className="text-lg font-semibold">
          {section === 'main'
            ? t('web.routes.movingParts', 'Moving Parts')
            : section === 'storage'
              ? t('web.storage.title', 'Storage')
              : modeTitle}
        </h1>
        <Button
          ref={toggleRef}
          type="button"
          variant="outline"
          aria-controls={sidebarId}
          aria-expanded={sidebarOpen}
          aria-label={
            sidebarOpen
              ? t('web.movingParts.hideSteps', 'Hide steps')
              : t('web.movingParts.showSteps', 'Show steps')
          }
          onClick={toggleSidebar}
          onKeyDown={closeOnEscape}
          className="ml-auto"
        >
          <PanelRightIcon aria-hidden />
          {t('web.movingParts.steps', 'Steps')}
        </Button>
      </header>
      <div
        ref={panelRef}
        inert={!isDesktop && sidebarOpen}
        className="col-start-1 row-start-2 flex min-h-0 flex-col"
      >
        <div
          ref={scrollRef}
          data-moving-parts-scroll=""
          className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek"
        >
          <article
            className={cn(
              'mx-auto w-full space-y-5 px-4 py-5 sm:px-12 sm:py-6',
              isTopic ? 'max-w-4xl' : 'max-w-2xl'
            )}
          >
            <section aria-labelledby={headingId} className="space-y-4">
              <header className="space-y-1">
                {isTopic && (
                  <p className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
                    {t(
                      'web.movingParts.comparisonIndex',
                      'Proposed design · {{index}} of {{count}}',
                      { index, count: comparisonTopics.length }
                    )}
                  </p>
                )}
                {typeof section === 'number' && (
                  <p className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
                    {t('web.movingParts.walkthroughStep', 'Step {{number}}', { number: section })}
                  </p>
                )}
                <h2 ref={headingRef} id={headingId} tabIndex={-1} className="text-xl font-semibold">
                  {pageTitle}
                </h2>
              </header>
              {section === 1 && (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {t(
                    'web.movingParts.walkthroughDescription',
                    'Start with the local PC setup. Steps 2–7 are the rest of Christopher mode. Agentic mode is Steps 8–10.'
                  )}
                </p>
              )}
              {section === 'main' && (
                <MovingPartsOverview headingId={headingId}>
                  <Button asChild variant="outline">
                    <a
                      href={sectionHref(comparisonTopics[0])}
                      onClick={(event) => selectSection(event, comparisonTopics[0], true)}
                    >
                      {t('web.movingParts.compareOptions', 'Compare Agentic options')}
                      <ArrowRightIcon aria-hidden />
                    </a>
                  </Button>
                </MovingPartsOverview>
              )}
              {typeof section === 'number' && (
                <MovingPartsStepTabs key={section} step={section} title={pageTitle} />
              )}
              {isTopic && <MovingPartsComparison headingId={headingId} topic={section} />}
              {section === 3 && (
                <Button asChild variant="outline">
                  <a
                    href={sectionHref('storage')}
                    onClick={(event) => selectSection(event, 'storage', true)}
                  >
                    {t('web.storage.view', 'View Google Drive storage')}
                    <ArrowRightIcon aria-hidden />
                  </a>
                </Button>
              )}
              {section === FIRST_AGENTIC_STEP && (
                <Button asChild variant="outline">
                  <a
                    href={sectionHref(presenceTopic)}
                    onClick={(event) => selectSection(event, presenceTopic, true)}
                  >
                    {t('web.movingParts.compareDetection', 'Compare detection options')}
                    <ArrowRightIcon aria-hidden />
                  </a>
                </Button>
              )}
              {section === 'storage' && <GoogleDriveStorage />}
              {isTopic && section.id === 'sync' && <GoogleDriveStorage agentic />}
            </section>
            {section === FIRST_AGENTIC_STEP - 1 && (
              <p className="border-t border-border pt-4 text-sm text-muted-foreground">
                {t(
                  'web.movingParts.christopherModeNotReached',
                  'Not reached yet: Christopher mode completed. Steps 3 to 7 are not delivered.'
                )}
              </p>
            )}
          </article>
        </div>
        <div className="shrink-0 border-t border-border">
          <nav
            aria-label={t('web.movingParts.stepNavigation', 'Step navigation')}
            className={cn(
              'mx-auto flex w-full items-center gap-3 px-4 py-2 sm:px-12',
              isTopic ? 'max-w-4xl' : 'max-w-2xl'
            )}
          >
            {previous && (
              <Button asChild variant="outline">
                <a
                  href={sectionHref(previous)}
                  onClick={(event) => selectSection(event, previous, true)}
                >
                  <ArrowLeftIcon aria-hidden />
                  {t('web.movingParts.previous', 'Previous')}
                </a>
              </Button>
            )}
            {next && (
              <Button asChild variant="outline" className="ml-auto">
                <a href={sectionHref(next)} onClick={(event) => selectSection(event, next, true)}>
                  {t('web.movingParts.next', 'Next')}
                  <ArrowRightIcon aria-hidden />
                </a>
              </Button>
            )}
          </nav>
        </div>
      </div>
      <aside
        ref={sidebarRef}
        id={sidebarId}
        hidden={!sidebarOpen}
        className={cn(
          'row-start-2 min-h-0 overflow-y-auto border-l border-border bg-card p-3 text-card-foreground scrollbar-sleek',
          isDesktop ? 'col-start-2' : 'col-start-1 z-10 w-3/4 max-w-72 justify-self-end shadow-xs'
        )}
      >
        <MovingPartsNavigation
          section={section}
          shortTitles={shortTitles}
          selectedLinkRef={selectedLinkRef}
          selectSection={selectSection}
          closeOnEscape={closeOnEscape}
          isDesktop={isDesktop}
        />
      </aside>
    </div>
  )
}
