import { useTranslate } from '@/i18n/use-translate'
import type { ComparisonTopic } from './moving-parts-topic'

export function MovingPartsComparison({
  topic,
  headingId
}: {
  topic: ComparisonTopic
  headingId: string
}): React.JSX.Element {
  const t = useTranslate()
  const { note, columns, rows } = topic.content(t)

  return (
    <>
      <p className="text-sm leading-relaxed text-muted-foreground">{note}</p>
      <div className="@container overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
        <table
          aria-labelledby={headingId}
          className="w-full table-fixed text-left text-sm leading-snug wrap-anywhere @max-[34rem]:block"
        >
          <thead className="border-b border-border bg-muted @max-[34rem]:sr-only">
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col" className="px-4 py-3 font-semibold">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border @max-[34rem]:block">
            {rows.map(([subject, ...values]) => (
              <tr key={subject + values[0]} className="@max-[34rem]:block @max-[34rem]:pb-2">
                <th
                  scope="row"
                  className="px-4 py-3 align-top font-medium @max-[34rem]:block @max-[34rem]:bg-muted @max-[34rem]:py-2"
                >
                  {subject}
                </th>
                {values.map((value, i) => (
                  <td
                    key={columns[i + 1]}
                    className="px-4 py-3 align-top @max-[34rem]:grid @max-[34rem]:grid-cols-[34%_1fr] @max-[34rem]:gap-3 @max-[34rem]:pt-2 @max-[34rem]:pb-0"
                  >
                    <span
                      aria-hidden
                      className="hidden text-xs font-medium text-muted-foreground @max-[34rem]:block"
                    >
                      {columns[i + 1]}
                    </span>
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
