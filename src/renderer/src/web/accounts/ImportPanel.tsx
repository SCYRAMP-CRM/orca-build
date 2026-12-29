import { useState } from 'react'
import { DatabaseZapIcon, SearchCheckIcon } from 'lucide-react'
import { ConfirmDialog } from './ui/confirm-dialog'
import { Button } from './ui/button'
import type { ImportReport } from '../../../../shared/accounts-tabs/email-accounts'
import { runEmailImport } from './email-data'
import { humanOnly, onHuman } from './human-guard'

const kb = (n: number) => (n < 1024 ? `${n} bytes` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`)
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

export function ImportPanel({
  report,
  onReport,
  onCopied
}: {
  report: ImportReport | null
  onReport: (r: ImportReport) => void
  onCopied: () => void
}) {
  const [busy, setBusy] = useState<'check' | 'copy' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)

  const run = async (apply: boolean) => {
    setBusy(apply ? 'copy' : 'check')
    setError(null)
    const r = await runEmailImport(apply)
    setBusy(null)
    if (!r.ok) {
      setError(r.message)
      return
    }
    onReport(r.report)
    if (apply) onCopied()
  }

  const plan = report?.plan ?? null
  const todo = plan ? plan.insert + plan.update : 0
  const canCopy = report?.mode === 'check' && plan !== null && busy === null

  return (
    <section
      aria-label="Copy from the CRM"
      data-import-panel
      className="mt-6 flex flex-col gap-3 rounded-lg border border-hairline bg-surface-card p-4"
    >
      <div className="flex items-center gap-2">
        <DatabaseZapIcon aria-hidden className="size-4 shrink-0 text-body" />
        <h3 className="text-title-sm text-ink">Copy from the CRM</h3>
      </div>
      <p className="max-w-[64ch] text-body-sm text-body">
        Brings the CRM's email accounts into the new database, one way: the CRM is only read, and
        nothing is taken away anywhere. Run it as often as you like; what is already there is left
        alone. Passwords are encrypted before they are stored and are never shown here. "Check"
        writes nothing.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          {...humanOnly}
          variant="secondary"
          disabled={busy !== null}
          onClick={onHuman(() => void run(false))}
        >
          <SearchCheckIcon aria-hidden />
          {busy === 'check' ? 'Checking…' : 'Check what the CRM has'}
        </Button>
        <Button
          {...humanOnly}
          disabled={!canCopy}
          onClick={onHuman(() => setAsking(true))}
          title={canCopy ? undefined : 'Check first, so you see what a copy would do'}
        >
          {busy === 'copy' ? 'Copying…' : 'Copy to the new database'}
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      )}

      {report && (
        <div
          role="status"
          data-import-report
          className="rounded-md bg-surface-strong px-3 py-2.5 text-body-sm text-body-strong"
        >
          <p>
            <span className="font-semibold">
              {report.mode === 'copy' ? 'Copied.' : 'The CRM has'}
            </span>{' '}
            {many(report.crm.total, 'email account')} ({report.crm.active} active,{' '}
            {report.crm.disabled} disabled), {report.crm.withPassword} with a password,{' '}
            {many(report.crm.uses, 'use')}, about {kb(report.crm.bytes)}.
          </p>
          {report.plan ? (
            <p className="mt-1">
              {report.mode === 'copy' && report.done
                ? `Written: ${report.done.inserted} new, ${report.done.updated} updated, ${report.done.unchanged} unchanged${report.done.flaggedGone ? `, ${report.done.flaggedGone} flagged as gone from the CRM` : ''} (${many(report.done.batches, 'batch', 'batches')}).`
                : `A copy would add ${report.plan.insert}, update ${report.plan.update}, leave ${report.plan.unchanged} as they are${report.plan.goneFromCrm ? `, and flag ${report.plan.goneFromCrm} that are gone from the CRM` : ''}.`}
            </p>
          ) : (
            report.planNote && <p className="mt-1 text-body">{report.planNote}</p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Copy the CRM's email accounts?"
        detail={`${many(todo, 'account')} will be written to the new database (${plan?.insert ?? 0} new, ${plan?.update ?? 0} updated), passwords encrypted. The CRM is only read, and nothing is taken away. You can run it again.`}
        action="Copy"
        onConfirm={() => run(true)}
      />
    </section>
  )
}
