import { useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'

export type AccountsColumn<Row> = {
  label: string
  /** What the column sorts by. */
  value: (row: Row) => string
  render?: (row: Row) => React.ReactNode
}

/** A table where there is room for one, and a card per row where there is not. */
export function AccountsTable<Row extends { id: string; disabled: boolean }>({
  label,
  rows,
  columns
}: {
  label: string
  rows: Row[]
  columns: AccountsColumn<Row>[]
}): React.JSX.Element {
  const t = useTranslate()
  const [sort, setSort] = useState({ column: 0, ascending: true })
  const by = columns[sort.column]
  const sorted = [...rows].sort((a, b) => {
    const [x, y] = [by.value(a), by.value(b)]
    // Empty cells stay at the bottom whichever way the column runs.
    if (!x || !y) {
      return x ? -1 : y ? 1 : 0
    }
    return x.localeCompare(y, undefined, { numeric: true }) * (sort.ascending ? 1 : -1)
  })
  const Arrow = sort.ascending ? ArrowUp : ArrowDown

  return (
    <div className="@container">
      <div className="overflow-x-auto rounded-lg @max-2xl:overflow-visible @2xl:border @2xl:border-border scrollbar-sleek">
        <table aria-label={label} className="w-full text-left text-sm @max-2xl:block">
          <thead className="bg-muted text-xs text-muted-foreground @max-2xl:hidden">
            <tr>
              {columns.map((column, index) => (
                <th
                  key={column.label}
                  scope="col"
                  className="px-3 py-2 font-medium whitespace-nowrap"
                  aria-sort={
                    sort.column !== index ? 'none' : sort.ascending ? 'ascending' : 'descending'
                  }
                >
                  <button
                    type="button"
                    className="flex cursor-pointer items-center gap-1"
                    title={t('accountsPage.sortBy', 'Sort by this column')}
                    onClick={() =>
                      setSort({
                        column: index,
                        ascending: sort.column !== index || !sort.ascending
                      })
                    }
                  >
                    {column.label}
                    {sort.column === index ? <Arrow aria-hidden className="size-3" /> : null}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="@max-2xl:flex @max-2xl:flex-col @max-2xl:gap-2">
            {sorted.map((row) => (
              <tr
                key={row.id}
                data-disabled={row.disabled ? '' : undefined}
                className="border-border align-top data-[disabled]:text-muted-foreground @2xl:border-t @max-2xl:block @max-2xl:rounded-lg @max-2xl:border @max-2xl:bg-muted/40 @max-2xl:p-2"
              >
                {columns.map((column, index) => (
                  <td
                    key={column.label}
                    className="min-w-24 px-3 py-2 [overflow-wrap:anywhere] @max-2xl:flex @max-2xl:gap-3 @max-2xl:px-1 @max-2xl:py-1"
                  >
                    {index > 0 ? (
                      <span className="hidden w-28 shrink-0 text-xs text-muted-foreground @max-2xl:block">
                        {column.label}
                      </span>
                    ) : null}
                    <span className="min-w-0 flex-1">
                      {column.render
                        ? column.render(row)
                        : column.value(row) || <span className="text-muted-foreground">—</span>}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
