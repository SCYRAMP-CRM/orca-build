import { useId } from 'react'
import { cn } from './class-names'
import {
  DESCRIPTION_HINT,
  descriptionRefusal
} from '../../../../shared/accounts-tabs/account-description'

const areaClass =
  'min-h-20 w-full min-w-0 rounded-md border bg-surface-card px-3 py-2 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring'

export function DescriptionField({
  label,
  value,
  onChange,
  max,
  hiddenMessage
}: {
  label: string
  value: string
  onChange: (v: string) => void
  max: number
  /** Set when the STORED text looked like a secret: the box is replaced by this sentence and the stored text is kept as it is. */
  hiddenMessage?: string | null
}) {
  const id = useId()
  const refusal = hiddenMessage ? null : descriptionRefusal(value)
  return (
    <div className="flex flex-col gap-1" data-description-field>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <label htmlFor={id} className="text-caption text-body">
          {label}
        </label>
        <span
          id={`${id}-hint`}
          data-description-hint
          className="text-caption font-medium text-body-strong"
        >
          {DESCRIPTION_HINT}
        </span>
      </div>
      {hiddenMessage ? (
        <p
          id={id}
          className="rounded-md border border-dashed border-hairline-control px-3 py-2 text-body-sm text-body italic"
        >
          {hiddenMessage}
        </p>
      ) : (
        <textarea
          id={id}
          className={cn(areaClass, refusal ? 'border-error' : 'border-hairline-control')}
          value={value}
          maxLength={max}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={refusal ? `${id}-hint ${id}-refusal` : `${id}-hint`}
          aria-invalid={refusal !== null}
        />
      )}
      {refusal && (
        <p
          id={`${id}-refusal`}
          role="alert"
          data-description-refusal
          className="text-body-sm text-error"
        >
          {refusal}
        </p>
      )}
    </div>
  )
}
