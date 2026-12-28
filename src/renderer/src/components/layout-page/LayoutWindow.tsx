import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import type { Translate } from '@/i18n/use-translate'
import { defaultLayoutName } from './chat-layouts-model'
import { failureText, openSavedLayout, overrideSavedLayout } from './chat-layouts-actions'
import { useChatLayoutsStore } from './chat-layouts-local'
import type { SaveFailure } from './chat-layouts-store'
import { LayoutRow, NameForm } from './LayoutRow'
import {
  LAYOUT_MAX_PANES,
  LAYOUT_MIN_PANES,
  paneKey,
  sameSnapshot,
  type LayoutSnapshot
} from './layout-model'
import { currentSnapshot, useLayoutStore } from './layout-store'
import { useChatLayoutsLive } from './use-chat-layouts-live'
import { useLayoutChats } from './use-layout-chats'

const COUNTS = Array.from(
  { length: LAYOUT_MAX_PANES - LAYOUT_MIN_PANES + 1 },
  (_, offset) => LAYOUT_MIN_PANES + offset
)

/** The window of the Layout button: saved layouts to open, Override, Save as new, Rename, Delete, and the screen count. */
export function LayoutWindow(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Computers choose how many screens; a phone shows one screen at a time. */
  showScreenCount: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const { open, onOpenChange, showScreenCount } = props
  useChatLayoutsLive(open)
  const layouts = useChatLayoutsStore((state) => state.layouts)
  const status = useChatLayoutsStore((state) => state.status)
  const activeId = useChatLayoutsStore((state) => state.activeId)
  const count = useLayoutStore((state) => state.count)
  const screens = useLayoutStore((state) => state.screens)
  const changeCount = useLayoutStore((state) => state.changeCount)
  const chats = useLayoutChats()
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const busyRef = useRef(false)
  // What is on screen now; `screens` and `count` are what change it.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the snapshot is read from the store, these are its triggers
  const now: LayoutSnapshot = useMemo(() => currentSnapshot(), [screens, count])
  const titles = useMemo(() => {
    const map = new Map<string, string>()
    for (const row of chats) {
      // The workspace name tells apart chats that share a title ("Home Chat" of two agents).
      map.set(
        paneKey(row),
        row.workspaceName && row.workspaceName !== row.title
          ? `${row.title} (${row.workspaceName})`
          : row.title
      )
    }
    return map
  }, [chats])
  const active = layouts.find((layout) => layout.id === activeId)
  // The layout in use comes first, so its Override is seen without scrolling.
  const ordered = active
    ? [active, ...layouts.filter((layout) => layout.id !== active.id)]
    : layouts

  const run = (work: () => Promise<SaveFailure | null>): void => {
    if (busyRef.current) {
      return
    }
    busyRef.current = true
    setBusy(true)
    setProblem(null)
    void work()
      .then((failure) => setProblem(failure ? failureText(t, failure) : null))
      .catch(() => setProblem(failureText(t, 'storage')))
      .finally(() => {
        busyRef.current = false
        setBusy(false)
      })
  }

  const close = (): void => onOpenChange(false)
  const defaultName = defaultLayoutName(
    layouts.map((layout) => layout.name),
    t('components.layoutPage.defaultName', 'Layout')
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="list" phoneSheet scrollable data-layout-window="">
        <DialogHeader>
          <DialogTitle>{t('components.layoutPage.title', 'Layout')}</DialogTitle>
          <DialogDescription>
            {t(
              'components.layoutPage.windowHint',
              'Choose a saved layout. Opening one changes only what is on screen; no chat is closed.'
            )}
          </DialogDescription>
        </DialogHeader>
        {showScreenCount ? (
          <div className="flex flex-wrap items-center gap-2">
            <span id="layout-screen-count" className="text-sm font-medium">
              {t('components.layoutPage.screens', 'Number of screens')}
            </span>
            <div role="group" aria-labelledby="layout-screen-count" className="flex gap-1">
              {COUNTS.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  data-layout-count={choice}
                  aria-pressed={choice === count}
                  onClick={() => changeCount(choice)}
                  className={
                    choice === count
                      ? 'size-8 rounded-md bg-accent text-sm font-semibold text-accent-foreground'
                      : 'size-8 rounded-md text-sm text-muted-foreground hover:bg-accent/60'
                  }
                >
                  {choice}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {problem ? (
          <p
            role="alert"
            data-layout-problem=""
            className="rounded-md border border-border p-2 text-xs"
          >
            {problem}
          </p>
        ) : null}
        <div className="min-h-0 space-y-2" aria-busy={status === 'loading'}>
          {status === 'failed' ? (
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>
                {t(
                  'components.layoutPage.loadFailed',
                  'Saved layouts could not be read in this browser.'
                )}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void useChatLayoutsStore.getState().load()}
              >
                {t('components.layoutPage.retry', 'Try again')}
              </Button>
            </div>
          ) : status !== 'ready' && layouts.length === 0 ? (
            <p role="status" className="text-sm text-muted-foreground">
              {t('components.layoutPage.loading', 'Reading saved layouts…')}
            </p>
          ) : layouts.length === 0 ? (
            <p data-layout-empty="" className="text-sm text-muted-foreground">
              {t('components.layoutPage.empty', 'No saved layouts yet.')}
            </p>
          ) : (
            <ul
              className="max-h-[min(24rem,50dvh)] space-y-2 scrollbar-sleek overflow-y-auto pr-1"
              aria-label={t('components.layoutPage.listLabel', 'Saved layouts')}
            >
              {ordered.map((layout) => (
                <LayoutRow
                  key={layout.id}
                  layout={layout}
                  inUse={layout.id === active?.id}
                  changed={layout.id === active?.id && !sameSnapshot(now, layout.snapshot)}
                  titleOf={(key) => titles.get(key)}
                  busy={busy}
                  run={run}
                  onOpen={() => {
                    openSavedLayout(t, layout)
                    close()
                  }}
                  onOverride={() =>
                    run(async () => {
                      const failure = await overrideSavedLayout(t, layout)
                      if (!failure) {
                        close()
                      }
                      return failure
                    })
                  }
                />
              ))}
            </ul>
          )}
        </div>
        <SaveAsNew
          t={t}
          saving={saving}
          setSaving={setSaving}
          defaultName={defaultName}
          busy={busy}
          onSave={(name) =>
            run(async () => {
              const result = await useChatLayoutsStore.getState().create(name, currentSnapshot())
              if (!result.ok) {
                return result.failure
              }
              toast(t('components.layoutPage.savedNew', 'Saved as “{{name}}”', { name }))
              setSaving(false)
              close()
              return null
            })
          }
        />
      </DialogContent>
    </Dialog>
  )
}

function SaveAsNew(props: {
  t: Translate
  saving: boolean
  setSaving: (saving: boolean) => void
  defaultName: string
  busy: boolean
  onSave: (name: string) => void
}): React.JSX.Element {
  const { t } = props
  return props.saving ? (
    <NameForm
      initial={props.defaultName}
      label={t('components.layoutPage.newName', 'Name of the new layout')}
      submitLabel={t('components.layoutPage.save', 'Save')}
      busy={props.busy}
      onCancel={() => props.setSaving(false)}
      onSubmit={props.onSave}
    />
  ) : (
    <div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-layout-save-new=""
        onClick={() => props.setSaving(true)}
      >
        {t('components.layoutPage.saveAsNew', 'Save as new layout')}
      </Button>
    </div>
  )
}
