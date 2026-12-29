import { useState } from 'react'
import { DatabaseZapIcon, SearchCheckIcon } from 'lucide-react'
import { ConfirmDialog } from './ui/confirm-dialog'
import { Button } from './ui/button'
import type { CodebaseImportReport } from '../../../../shared/accounts-tabs/codebase-accounts'
import { runCodebaseImport } from './codebases-data'

// compares: nothing is written anywhere. "Copy" is only offered after a check has shown what it would do, and asks first. Only counts and sizes are ever shown: no name, no link, no .env, no password.

const kb = (n: number) => (n < 1024 ? `${n} bytes` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`)
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

export function CodebaseImportPanel({
  report,
  onReport,
  onCopied
}: {
  report: CodebaseImportReport | null
  onReport: (r: CodebaseImportReport) => void
  onCopied: () => void
}) {
  const [busy, setBusy] = useState<'check' | 'copy' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)

  const run = async (apply: boolean) => {
    setBusy(apply ? 'copy' : 'check')
    setError(null)
    const r = await runCodebaseImport(apply)
    setBusy(null)
    if (!r.ok) {
      setError(r.message)
      return
    }
    onReport(r.report)
    if (apply) onCopied()
  }

  const plan = report?.plan ?? null
  const todo = plan
    ? plan.codebases.insert + plan.codebases.update + plan.platforms.insert + plan.platforms.update
    : 0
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
        Brings the CRM's codebases and the platform accounts connected to them into the new
        database, one way: the CRM is only read, and nothing is taken away anywhere. Run it as often
        as you like; what is already there is left alone. No .env file and no password is ever
        copied: only that one exists. "Check" writes nothing.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy !== null} onClick={() => void run(false)}>
          <SearchCheckIcon aria-hidden />
          {busy === 'check' ? 'Checking…' : 'Check what the CRM has'}
        </Button>
        <Button
          disabled={!canCopy}
          onClick={() => setAsking(true)}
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
            {many(report.crm.codebases, 'codebase')} ({report.crm.live} live, {report.crm.retired}{' '}
            retired), {report.crm.withEnv} with a .env ({many(report.crm.envVars, 'variable')},
            counted and never copied), {many(report.crm.details, 'detail row')},{' '}
            {many(report.crm.platforms, 'platform account')} with{' '}
            {many(report.crm.links, 'codebase link')}, about {kb(report.crm.bytes)}.
          </p>
          {report.crm.hiddenValues > 0 && (
            <p className="mt-1 text-body">
              {many(report.crm.hiddenValues, 'link or note')} looked like a secret and are kept only
              as "hidden".
            </p>
          )}
          {report.plan ? (
            <>
              {report.mode === 'copy' && report.done ? (
                <p className="mt-1">
                  Written: codebases {report.done.codebases.inserted} new,{' '}
                  {report.done.codebases.updated} updated, {report.done.codebases.unchanged}{' '}
                  unchanged; platform accounts {report.done.platforms.inserted} new,{' '}
                  {report.done.platforms.updated} updated, {report.done.platforms.unchanged}{' '}
                  unchanged
                  {report.done.codebases.flaggedGone + report.done.platforms.flaggedGone
                    ? `, ${report.done.codebases.flaggedGone + report.done.platforms.flaggedGone} flagged as gone from the CRM`
                    : ''}{' '}
                  ({many(report.done.batches, 'batch', 'batches')}).
                </p>
              ) : (
                <p className="mt-1">
                  A copy would add {report.plan.codebases.insert} codebases and{' '}
                  {report.plan.platforms.insert} platform accounts, update{' '}
                  {report.plan.codebases.update + report.plan.platforms.update}, and leave{' '}
                  {report.plan.codebases.unchanged + report.plan.platforms.unchanged} as they are.
                </p>
              )}
            </>
          ) : (
            report.planNote && <p className="mt-1 text-body">{report.planNote}</p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Copy the CRM's codebases?"
        detail={`${many(todo, 'row')} will be written to the new database. No .env and no password is copied. The CRM is only read, and nothing is taken away. You can run it again.`}
        action="Copy"
        onConfirm={() => run(true)}
      />
    </section>
  )
}
