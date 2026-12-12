import { useMemo, useRef, useState } from 'react'
import * as DialogPrimitive from 'radix-ui/dialog'
import { CornerDownLeftIcon, HomeIcon, SearchIcon, TerminalSquareIcon } from 'lucide-react'
import { DialogOverlay } from '@/components/ui/dialog'
import { usePortalContainer } from '@/components/ui/portal-container-context'
import { OverlayFocusScope, useOverlayFocusScope } from '@/components/ui/use-overlay-focus-scope'
import { cn } from '@/lib/class-names'
import { handleImeOverlayEscape } from '@/lib/text-input/ime/ime-overlay-escape'
import { handleOverlayCloseAutoFocus } from '@/lib/overlay-interaction/overlay-focus-ownership'
import { useTranslate } from '@/i18n/use-translate'
import { filterWebRouteChoices, type WebRouteChoice } from './web-route-search-model'
import type { WebRoute } from './web-route'

const FIELD_ID = 'web-route-spotlight-field'
const LIST_ID = 'web-route-spotlight-list'
const optionId = (index: number): string => `web-route-spotlight-opt-${index}`
const ROUTE_ICONS = { home: HomeIcon, orca: TerminalSquareIcon } as const

function Kbd({ className, ...props }: React.ComponentProps<'kbd'>): React.JSX.Element {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'pointer-events-none inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] bg-muted px-1 font-mono text-[12px] leading-[1.5] text-muted-foreground select-none',
        className
      )}
      {...props}
    />
  )
}

function isTypedCharacter(event: React.KeyboardEvent): boolean {
  if (event.nativeEvent.isComposing || event.key === ' ') {
    return false
  }
  const altGraph = event.getModifierState('AltGraph')
  if ((event.ctrlKey || event.altKey) && !altGraph) {
    return false
  }
  return !event.metaKey && Array.from(event.key).length === 1
}

function SpotlightBody({
  choices,
  current,
  onChoose
}: {
  choices: readonly WebRouteChoice[]
  current: WebRoute
  onChoose: (route: WebRoute) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const results = useMemo(() => filterWebRouteChoices(choices, query), [choices, query])
  const activeIndex = Math.min(active, Math.max(0, results.length - 1))
  const activeOption = results[activeIndex] ? optionId(activeIndex) : undefined

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.nativeEvent.isComposing) {
      return
    }
    const field = document.getElementById(FIELD_ID) as HTMLInputElement | null
    if (field && event.target === listRef.current && isTypedCharacter(event)) {
      // Why: a letter typed while the list holds focus belongs to the search field.
      field.focus({ preventScroll: true })
      field.setSelectionRange(field.value.length, field.value.length)
      return
    }
    const last = results.length - 1
    if (event.key === 'ArrowDown') {
      setActive(Math.min(activeIndex + 1, last))
    } else if (event.key === 'ArrowUp') {
      setActive(Math.max(activeIndex - 1, 0))
    } else if (event.key === 'PageDown') {
      setActive(Math.min(activeIndex + 6, last))
    } else if (event.key === 'PageUp') {
      setActive(Math.max(activeIndex - 6, 0))
    } else if (event.key === 'Enter') {
      if (results[activeIndex]) {
        onChoose(results[activeIndex].route)
      }
    } else {
      return
    }
    event.preventDefault()
  }

  return (
    <div onKeyDown={onKeyDown}>
      <div className="flex items-center gap-2 border-b border-border px-4">
        <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <input
          id={FIELD_ID}
          type="text"
          role="combobox"
          aria-expanded
          aria-controls={LIST_ID}
          aria-activedescendant={activeOption}
          aria-label={t('web.routes.searchLabel', 'Search pages')}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          placeholder={t('web.routes.searchPlaceholder', 'Search pages…')}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          className="h-12 min-w-0 flex-1 bg-transparent text-[16px] leading-[1.55] text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        <Kbd className="pointer-coarse:hidden">{t('web.routes.escape', 'Esc')}</Kbd>
      </div>
      <div
        ref={listRef}
        id={LIST_ID}
        role="listbox"
        tabIndex={-1}
        aria-label={t('web.routes.searchResults', 'Results')}
        aria-activedescendant={activeOption}
        className="max-h-[min(46dvh,420px)] overflow-y-auto overscroll-contain rounded-[12px] p-2 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        {results.length === 0 ? (
          <p
            role="status"
            className="px-3 py-8 text-center text-[14px] leading-[1.5] text-muted-foreground"
          >
            {t('web.routes.searchEmpty', 'Nothing matches “{{query}}”.', { query: query.trim() })}
          </p>
        ) : (
          results.map((choice, index) => {
            const Icon = ROUTE_ICONS[choice.route]
            const selected = index === activeIndex
            return (
              <div key={choice.route} role="presentation">
                {!query.trim() && index === 0 ? (
                  <p
                    aria-hidden
                    className="px-3 pt-0.5 pb-1 text-[13px] leading-[1.4] text-muted-foreground"
                  >
                    {t('web.routes.searchGroup', 'Pages')}
                  </p>
                ) : null}
                <div
                  id={optionId(index)}
                  role="option"
                  aria-selected={selected}
                  aria-current={choice.route === current ? 'page' : undefined}
                  data-selected={selected}
                  onMouseMove={() => index !== activeIndex && setActive(index)}
                  onClick={() => onChoose(choice.route)}
                  className="jump-palette-item flex min-h-12 cursor-pointer items-center gap-3 rounded-[12px] px-3 py-2 transition-colors"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-md border border-border bg-muted text-foreground">
                    <Icon aria-hidden className="size-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] leading-[1.4] font-medium text-foreground">
                      {choice.label}
                    </span>
                    <span className="block truncate text-[13px] leading-[1.4] text-muted-foreground">
                      <span className="sr-only">{t('web.routes.searchKind', 'Page')}, </span>
                      {choice.hint}
                    </span>
                  </span>
                  {selected ? (
                    <CornerDownLeftIcon
                      aria-hidden
                      className="size-3.5 shrink-0 text-muted-foreground pointer-coarse:hidden"
                    />
                  ) : null}
                </div>
              </div>
            )
          })
        )}
      </div>
      <div className="flex items-center gap-3 border-t border-border px-4 py-2 text-[13px] leading-[1.4] text-muted-foreground pointer-coarse:hidden">
        <span>
          <Kbd>↑↓</Kbd> {t('web.routes.searchMove', 'move')}
        </span>
        <span>
          <Kbd>↵</Kbd> {t('web.routes.searchOpen', 'open')}
        </span>
      </div>
      <p role="status" className="sr-only">
        {t('web.routes.searchCount', '{{count}} results', {
          count: results.length,
          defaultValue_one: '{{count}} result'
        })}
      </p>
    </div>
  )
}

export function WebRouteSpotlight({
  open,
  onOpenChange,
  openedByKey,
  choices,
  current,
  onChoose,
  restoreFocusTo
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  openedByKey: boolean
  choices: readonly WebRouteChoice[]
  current: WebRoute
  onChoose: (route: WebRoute) => void
  restoreFocusTo: React.RefObject<HTMLElement | null>
}): React.JSX.Element {
  const t = useTranslate()
  const portalContainer = usePortalContainer()
  const { ref: focusScopeRef, scope } = useOverlayFocusScope()

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal container={portalContainer ?? undefined}>
        <DialogOverlay className="bg-[#1a161166] dark:bg-[#0a0a0ab8]" />
        <OverlayFocusScope value={scope}>
          <DialogPrimitive.Content
            ref={focusScopeRef}
            data-slot="web-route-spotlight"
            aria-describedby={undefined}
            className="fixed top-[max(env(safe-area-inset-top),12px)] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-[24px] border border-floating-border bg-dialog-surface text-foreground shadow-[0_12px_32px_rgba(0,0,0,0.12)] outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 sm:top-[12vh] dark:shadow-[0_16px_48px_rgba(0,0,0,0.6)]"
            onEscapeKeyDown={(event) => handleImeOverlayEscape(event)}
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              // Why: on a touch screen the list takes focus so the phone keyboard stays down until the field is tapped.
              const coarse = window.matchMedia('(pointer: coarse)').matches
              const target = coarse && !openedByKey ? LIST_ID : FIELD_ID
              document.getElementById(target)?.focus({ preventScroll: true })
            }}
            onCloseAutoFocus={(event) =>
              handleOverlayCloseAutoFocus(event, (closeEvent) => {
                // Why: the dialog has no Radix trigger to hand focus back to.
                closeEvent.preventDefault()
                restoreFocusTo.current?.focus()
              })
            }
          >
            <DialogPrimitive.Title className="sr-only">
              {t('web.routes.search', 'Search')}
            </DialogPrimitive.Title>
            <SpotlightBody choices={choices} current={current} onChoose={onChoose} />
          </DialogPrimitive.Content>
        </OverlayFocusScope>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
