import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode
} from 'react'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronsUpDownIcon,
  CopyIcon,
  CheckIcon,
  PencilIcon
} from 'lucide-react'
import { Button } from './ui/button'
import { cn } from './class-names'
import {
  ariaSort,
  layoutFor,
  nextSort,
  sortRows,
  type Layout,
  type SortState,
  type SortValue
} from '../../../../shared/accounts-tabs/accounts-table'
import { humanOnly, onHuman } from './human-guard'
import { useTranslate } from '@/i18n/use-translate'

// sortable columns (the header is a button; aria-sort says which), zebra rows and a hover, the first column pinned when the table has to scroll sideways, a copy button on every row, and a row that
// opens its details with Enter, Space or a click. Where the area is narrow (a phone) every row is a CARD instead: the name as the title with the state as a small badge, the other columns as label and
// value lines, the same copy button, a tap anywhere on the card opens it, and a small "Sort by" select (the header is not there). The choice is by the width of the area the list sits in (measured,
// not guessed from the device), so the same screen changes layout when the window is made wider or narrower.

export interface Column<T> {
  key: string
  label: string
  /** What the column sorts by; leave out for a column that cannot be sorted. */
  sort?: (row: T) => SortValue
  /** The cell in the table, and the value on a card. */
  render: (row: T) => ReactNode
  /** On a card: show as a label and value line (default), or leave out (the title and badge already say it). */
  card?: 'line' | 'hide'
  /** Class names for the cell (a width, no wrapping, a monospace face...). */
  cell?: string
}

export interface DataTableProps<T> {
  label: string
  rows: readonly T[]
  columns: readonly Column<T>[]
  rowKey: (row: T) => string
  sort: SortState
  onSort: (next: SortState) => void
  /** Opens a row's details (a click, Enter or Space on the row; a tap on the card). */
  onOpen?: (row: T) => void
  /** The card: its title and small badge. The first column is the pinned one in the table. */
  title: (row: T) => ReactNode
  /** The title of a CARD, when it is not the first column's cell (the Accounts tab starts its table with the Type, but a card is titled by the name). */
  cardTitle?: (row: T) => ReactNode
  badge?: (row: T) => ReactNode
  /** The text the row's copy button puts on the clipboard; null: no button for this row. */
  copyText?: (row: T) => string | null
  copyLabel?: (row: T) => string
  onEdit?: (row: T) => void
  editLabel?: (row: T) => string
  /** A row shown dimmed (switched off, retired). */
  dim?: (row: T) => boolean
  /** A row to scroll to and mark (a link from another tab). */
  highlightId?: string | null
  /** The rows are already in the order of the chosen column (a list that is cut into pages sorts first, then cuts): they are shown as given. */
  presorted?: boolean
  /** Forces a layout (tests, screenshots). Normally measured. */
  layout?: Layout
}

/** The width of an element's box, kept current. 0 until measured (before the first paint). */
function useWidth<E extends HTMLElement>(): [React.RefObject<E | null>, number] {
  const ref = useRef<E | null>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.getBoundingClientRect().width)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) =>
      setWidth(entries[0]?.contentRect.width ?? el.getBoundingClientRect().width)
    )
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width]
}

export function CopyButton({
  text,
  label,
  className
}: {
  text: string
  label: string
  className?: string
}) {
  const t = useTranslate()
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const hideTimer = setTimeout(() => setDone(false), 1600)
    return () => clearTimeout(hideTimer)
  }, [done])
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={className}
      aria-label={done ? t('auto.web.accounts.DataTable.cc9a910076', 'Copied') : label}
      title={done ? t('auto.web.accounts.DataTable.cc9a910076', 'Copied') : label}
      data-copy
      onClick={(e) => {
        e.stopPropagation()
        void navigator.clipboard?.writeText(text).then(
          () => setDone(true),
          () => {}
        )
      }}
    >
      {done ? <CheckIcon /> : <CopyIcon />}
    </Button>
  )
}

/** The visible Edit button of a row: a pencil and the word, 44 px high on a touch screen. It stops the click so the row's own click (open the details) does not also fire. */
function EditButton({
  label,
  onEdit,
  className
}: {
  label: string
  onEdit: () => void
  className?: string
}) {
  const t = useTranslate()
  return (
    <Button
      {...humanOnly}
      type="button"
      variant="secondary"
      size="sm"
      className={cn('pointer-coarse:h-11 pointer-coarse:px-3', className)}
      aria-label={label}
      data-edit
      onClick={onHuman((e) => {
        e.stopPropagation()
        onEdit()
      })}
    >
      <PencilIcon aria-hidden />
      {t('auto.web.accounts.DataTable.58c4ad2ee3', 'Edit')}
    </Button>
  )
}

export function DataTable<T>(p: DataTableProps<T>) {
  const t = useTranslate()
  const [box, width] = useWidth<HTMLDivElement>()
  const layout: Layout = p.layout ?? (width === 0 ? 'table' : layoutFor(width))
  const sortCol = p.columns.find((c) => c.key === p.sort.key && c.sort)
  const rows =
    sortCol?.sort && !p.presorted ? sortRows(p.rows, sortCol.sort, p.sort.dir) : [...p.rows]
  const sortable = p.columns.filter((c) => c.sort)

  // A row named by a link from another tab: scrolled into view, and marked.
  useEffect(() => {
    if (!p.highlightId) return
    const el = box.current?.querySelector<HTMLElement>(
      `[data-row-id="${CSS.escape(p.highlightId)}"]`
    )
    el?.scrollIntoView({ block: 'center' })
  }, [p.highlightId, rows.length, layout, box])

  const open = (row: T) => p.onOpen?.(row)
  const rowKeys = (row: T) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget || !p.onOpen) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      open(row)
    }
  }

  return (
    <div ref={box} data-accounts-list data-layout={layout}>
      {layout === 'cards' ? (
        <>
          <div className="mb-2 flex items-center gap-2 text-body-sm text-body">
            <label htmlFor="accounts-sort" className="shrink-0">
              {t('auto.web.accounts.DataTable.b2d8b2cc95', 'Sort by')}
            </label>
            <select
              id="accounts-sort"
              data-sort-select
              value={p.sort.key}
              onChange={(e) => p.onSort({ key: e.target.value, dir: 'asc' })}
              className="h-11 min-w-0 flex-1 rounded-md border border-hairline-control bg-surface-card px-3 text-body-md text-body-strong"
            >
              {sortable.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label={
                p.sort.dir === 'asc'
                  ? t('auto.web.accounts.DataTable.17c9be44ca', 'Ascending: press for descending')
                  : t('auto.web.accounts.DataTable.9c95beb232', 'Descending: press for ascending')
              }
              data-sort-dir
              onClick={() =>
                p.onSort({ key: p.sort.key, dir: p.sort.dir === 'asc' ? 'desc' : 'asc' })
              }
            >
              {p.sort.dir === 'asc' ? <ArrowUpIcon /> : <ArrowDownIcon />}
            </Button>
          </div>
          <ul aria-label={p.label} className="flex flex-col gap-2">
            {rows.map((r) => {
              const id = p.rowKey(r)
              const copy = p.copyText?.(r) ?? null
              return (
                <li
                  key={id}
                  data-row-id={id}
                  data-card
                  data-highlight={p.highlightId === id ? '' : undefined}
                  className={cn(
                    'relative rounded-lg border bg-surface-card p-3',
                    p.highlightId === id ? 'border-ink' : 'border-hairline',
                    p.dim?.(r) && 'opacity-70'
                  )}
                >
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      {p.onOpen ? (
                        <button
                          type="button"
                          onClick={() => open(r)}
                          className="focus-inset block w-full text-left text-body-md font-medium text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-['']"
                        >
                          {(p.cardTitle ?? p.title)(r)}
                        </button>
                      ) : (
                        <p className="text-body-md font-medium text-ink [overflow-wrap:anywhere]">
                          {(p.cardTitle ?? p.title)(r)}
                        </p>
                      )}
                      {p.badge && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-caption text-body">
                          {p.badge(r)}
                        </div>
                      )}
                    </div>
                    {copy && (
                      <CopyButton
                        text={copy}
                        label={
                          p.copyLabel?.(r) ?? t('auto.web.accounts.DataTable.806b79621d', 'Copy')
                        }
                        className="relative z-10 -mt-1 -mr-1 shrink-0"
                      />
                    )}
                    {p.onEdit && (
                      <EditButton
                        label={
                          p.editLabel?.(r) ?? t('auto.web.accounts.DataTable.58c4ad2ee3', 'Edit')
                        }
                        onEdit={() => p.onEdit?.(r)}
                        className="relative z-10 -mt-1 shrink-0"
                      />
                    )}
                  </div>
                  <dl className="mt-2 grid grid-cols-[minmax(5.5rem,auto)_1fr] gap-x-3 gap-y-1 text-body-sm">
                    {p.columns
                      .filter((c) => c.card !== 'hide')
                      .map((c) => (
                        <div key={c.key} className="contents">
                          <dt className="text-caption text-body">{c.label}</dt>
                          <dd className="min-w-0 text-body-strong [overflow-wrap:anywhere]">
                            {c.render(r)}
                          </dd>
                        </div>
                      ))}
                  </dl>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <div
          role="region"
          aria-label={t('auto.web.accounts.DataTable.6588156bac', '{{value0}}, scrolls sideways', {
            value0: p.label
          })}
          tabIndex={0}
          className="max-h-[70vh] overflow-auto rounded-lg border border-hairline"
        >
          <table
            aria-label={p.label}
            className="w-full min-w-[58rem] border-collapse text-left text-body-sm"
          >
            <thead>
              <tr>
                {p.columns.map((c, i) => (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={c.sort ? ariaSort(p.sort, c.key) : undefined}
                    className={cn(
                      'sticky top-0 z-10 whitespace-nowrap border-b border-hairline bg-surface-strong px-3 py-2 text-caption font-medium text-body-strong',
                      i === 0 && 'left-0 z-20'
                    )}
                  >
                    {c.sort ? (
                      <button
                        type="button"
                        data-sort={c.key}
                        onClick={() => p.onSort(nextSort(p.sort, c.key))}
                        className="focus-inset -mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:text-ink"
                      >
                        {c.label}
                        {p.sort.key === c.key ? (
                          p.sort.dir === 'asc' ? (
                            <ArrowUpIcon aria-hidden className="size-3.5" />
                          ) : (
                            <ArrowDownIcon aria-hidden className="size-3.5" />
                          )
                        ) : (
                          <ChevronsUpDownIcon aria-hidden className="size-3.5 opacity-50" />
                        )}
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                ))}
                {p.copyText && (
                  <th
                    scope="col"
                    className="sticky top-0 z-10 w-12 border-b border-hairline bg-surface-strong px-2 py-2"
                  >
                    <span className="sr-only">
                      {t('auto.web.accounts.DataTable.806b79621d', 'Copy')}
                    </span>
                  </th>
                )}
                {p.onEdit && (
                  <th
                    scope="col"
                    className="sticky top-0 z-10 w-20 border-b border-hairline bg-surface-strong px-2 py-2"
                  >
                    <span className="sr-only">
                      {t('auto.web.accounts.DataTable.58c4ad2ee3', 'Edit')}
                    </span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const id = p.rowKey(r)
                const copy = p.copyText?.(r) ?? null
                const marked = p.highlightId === id
                return (
                  <tr
                    key={id}
                    data-row-id={id}
                    data-highlight={marked ? '' : undefined}
                    tabIndex={p.onOpen ? 0 : undefined}
                    onClick={
                      p.onOpen
                        ? (e) =>
                            e.target instanceof Element && e.target.closest('a,button')
                              ? undefined
                              : open(r)
                        : undefined
                    }
                    onKeyDown={rowKeys(r)}
                    className={cn(
                      'bg-canvas even:bg-canvas-soft hover:bg-surface-strong focus-visible:bg-surface-strong focus-visible:outline-2 focus-visible:-outline-offset-2',
                      p.onOpen && 'cursor-pointer',
                      marked && 'bg-surface-strong outline-2 -outline-offset-2 outline-ink',
                      p.dim?.(r) && 'text-body'
                    )}
                  >
                    {p.columns.map((c, i) => (
                      <td
                        key={c.key}
                        className={cn(
                          'border-b border-hairline-soft px-3 py-2 align-top',
                          i === 0 && 'sticky left-0 z-[5] bg-inherit font-medium text-ink',
                          c.cell
                        )}
                      >
                        {i === 0 ? p.title(r) : c.render(r)}
                      </td>
                    ))}
                    {p.copyText && (
                      <td className="border-b border-hairline-soft px-1 py-1 align-top">
                        {copy && (
                          <CopyButton
                            text={copy}
                            label={
                              p.copyLabel?.(r) ??
                              t('auto.web.accounts.DataTable.806b79621d', 'Copy')
                            }
                          />
                        )}
                      </td>
                    )}
                    {p.onEdit && (
                      <td className="border-b border-hairline-soft px-1 py-1 align-top">
                        <EditButton
                          label={
                            p.editLabel?.(r) ?? t('auto.web.accounts.DataTable.58c4ad2ee3', 'Edit')
                          }
                          onEdit={() => p.onEdit?.(r)}
                        />
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
