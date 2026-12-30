import { cn } from '../class-names'
import { translate } from '@/i18n/i18n'

export type Status = 'running' | 'waiting' | 'done' | 'idle' | 'error'

const LABEL: Record<Status, string> = {
  running: 'Running',
  waiting: 'Waiting for you',
  done: 'Done',
  idle: 'Idle',
  error: translate('auto.web.accounts.ui.status.dot.feef9c68b7', 'Failed')
}

// Status never relies on colour alone: each state has its own shape (DESIGN.md › Semantic &
// Status) and a label. Only "running" moves: a ring scales out on a loop, static under
// reduced motion.
export function StatusDot({ status, className }: { status: Status; className?: string }) {
  return (
    <span
      role="img"
      aria-label={LABEL[status]}
      className={cn('relative inline-grid size-2.5 shrink-0 place-items-center', className)}
    >
      {status === 'running' && (
        <span
          aria-hidden
          className="absolute inset-0 animate-[ping-ring_1600ms_var(--ease-out-expo)_infinite] rounded-full bg-success motion-reduce:animate-none motion-reduce:bg-transparent motion-reduce:ring-1 motion-reduce:ring-success"
        />
      )}
      <span
        aria-hidden
        className={cn(
          'relative size-2.5 rounded-full',
          status === 'running' && 'bg-success',
          status === 'done' && 'bg-success',
          status === 'idle' && 'bg-status-idle',
          status === 'error' && 'bg-error',
          status === 'waiting' && 'border-2 border-warning'
        )}
      />
    </span>
  )
}

export function StatusLabel({ status }: { status: Status }) {
  return (
    <span className="inline-flex items-center gap-2 text-body-sm text-body-strong">
      <StatusDot status={status} />
      {LABEL[status]}
    </span>
  )
}
