import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import {
  cleanLayoutName,
  layoutChatTitles,
  summarizeNames,
  LAYOUT_NAME_MAX
} from './chat-layouts-model'
import { useChatLayoutsStore } from './chat-layouts-local'
import type { SaveFailure, SavedLayout } from './chat-layouts-store'
import { LayoutThumb } from './LayoutThumb'

type RowMode = 'view' | 'rename' | 'delete'

export function NameForm(props: {
  initial: string
  submitLabel: string
  label: string
  busy: boolean
  onSubmit: (name: string) => void
  onCancel: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [value, setValue] = useState(props.initial)
  const clean = cleanLayoutName(value)
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (clean && !props.busy) {
          props.onSubmit(clean)
        }
      }}
    >
      <Input
        autoFocus
        value={value}
        maxLength={LAYOUT_NAME_MAX}
        aria-label={props.label}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            // Closes this form only; the window stays.
            event.preventDefault()
            event.stopPropagation()
            props.onCancel()
          }
        }}
        className="h-9 min-w-0 flex-1"
      />
      <Button type="submit" size="sm" disabled={!clean || props.busy}>
        {props.submitLabel}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={props.onCancel}>
        {t('components.layoutPage.cancel', 'Cancel')}
      </Button>
    </form>
  )
}

export function LayoutRow(props: {
  layout: SavedLayout
  inUse: boolean
  changed: boolean
  titleOf: (key: string) => string | undefined
  busy: boolean
  run: (work: () => Promise<SaveFailure | null>) => void
  onOpen: () => void
  onOverride: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { layout } = props
  const [mode, setMode] = useState<RowMode>('view')
  const titles = layoutChatTitles(layout.snapshot, props.titleOf)
  const names = titles.map(
    (title) => title ?? t('components.layoutPage.closedChat', 'Chat not available')
  )
  const { shown, more } = summarizeNames(names, 3)
  return (
    <li
      data-layout-row=""
      data-layout-id={layout.id}
      aria-current={props.inUse ? 'true' : undefined}
      className={
        props.inUse
          ? 'rounded-md border border-foreground/40 bg-accent/40 p-2.5'
          : 'rounded-md border border-border p-2.5'
      }
    >
      {mode === 'rename' ? (
        <NameForm
          initial={layout.name}
          label={t('components.layoutPage.renameLabel', 'Layout name')}
          submitLabel={t('components.layoutPage.save', 'Save')}
          busy={props.busy}
          onCancel={() => setMode('view')}
          onSubmit={(name) =>
            props.run(async () => {
              const result = await useChatLayoutsStore.getState().rename(layout.id, name)
              if (result.ok) {
                setMode('view')
                return null
              }
              return result.failure
            })
          }
        />
      ) : (
        <button
          type="button"
          data-layout-open=""
          onClick={props.onOpen}
          aria-label={t('components.layoutPage.openLayout', 'Open layout {{name}}', {
            name: layout.name
          })}
          className="flex w-full min-w-0 items-center gap-3 rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <LayoutThumb snapshot={layout.snapshot} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate text-sm font-medium">{layout.name}</span>
              {props.inUse ? (
                <span
                  data-layout-in-use=""
                  className="shrink-0 rounded-full border border-foreground/40 px-1.5 py-px text-[11px] font-medium"
                >
                  {t('components.layoutPage.inUse', 'In use')}
                </span>
              ) : null}
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {names.length === 0
                ? t('components.layoutPage.noTabs', 'No chats')
                : shown.join(' · ') +
                  (more > 0
                    ? ` · ${t('components.layoutPage.more', '+{{n}} more', { n: more })}`
                    : '')}
            </span>
          </span>
        </button>
      )}
      {mode === 'delete' ? (
        <div role="group" className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            {t(
              'components.layoutPage.deleteAsk',
              'Delete “{{name}}”? Only the saved layout goes; no chat is closed.',
              { name: layout.name }
            )}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={props.busy}
            data-layout-delete-confirm=""
            onClick={() =>
              props.run(async () => {
                const result = await useChatLayoutsStore.getState().remove(layout.id)
                return result.ok ? null : result.failure
              })
            }
          >
            {t('components.layoutPage.delete', 'Delete')}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setMode('view')}>
            {t('components.layoutPage.cancel', 'Cancel')}
          </Button>
        </div>
      ) : mode === 'view' ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          {/* Every layout can be overridden with what is on screen; the one in use says when that is worth doing. */}
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-layout-override=""
            aria-label={t(
              'components.layoutPage.overrideNamed',
              'Override {{name}} with what is on screen',
              {
                name: layout.name
              }
            )}
            disabled={(props.inUse && !props.changed) || props.busy}
            onClick={props.onOverride}
          >
            {t('components.layoutPage.override', 'Override')}
          </Button>
          {props.inUse && props.changed ? (
            <span data-layout-changed="" className="text-xs text-muted-foreground">
              {t('components.layoutPage.changed', 'Changed since saved')}
            </span>
          ) : null}
          <span className="ml-auto flex gap-1">
            <Button type="button" size="sm" variant="ghost" onClick={() => setMode('rename')}>
              {t('components.layoutPage.rename', 'Rename')}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setMode('delete')}>
              {t('components.layoutPage.delete', 'Delete')}
            </Button>
          </span>
        </div>
      ) : null}
    </li>
  )
}
