import { useState } from 'react'
import { DatabaseZapIcon, SearchCheckIcon } from 'lucide-react'
import { ConfirmDialog } from './ui/confirm-dialog'
import { Button } from './ui/button'
import type { CodebaseImportReport } from '../../../../shared/accounts-tabs/codebase-accounts'
import { runCodebaseImport } from './codebases-data'
import { useTranslate } from '@/i18n/use-translate'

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
  const t = useTranslate()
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
      aria-label={t('auto.web.accounts.CodebaseImportPanel.246a36f5f3', 'Copy from the CRM')}
      data-import-panel
      className="mt-6 flex flex-col gap-3 rounded-lg border border-hairline bg-surface-card p-4"
    >
      <div className="flex items-center gap-2">
        <DatabaseZapIcon aria-hidden className="size-4 shrink-0 text-body" />
        <h3 className="text-title-sm text-ink">
          {t('auto.web.accounts.CodebaseImportPanel.246a36f5f3', 'Copy from the CRM')}
        </h3>
      </div>
      <p className="max-w-[64ch] text-body-sm text-body">
        {t(
          'auto.web.accounts.CodebaseImportPanel.f5795e84d2',
          'Brings the CRM\'s codebases and the platform accounts connected to them into the new database, one way: the CRM is only read, and nothing is taken away anywhere. Run it as often as you like; what is already there is left alone. No .env file and no password is ever copied: only that one exists. "Check" writes nothing.'
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy !== null} onClick={() => void run(false)}>
          <SearchCheckIcon aria-hidden />
          {busy === 'check'
            ? t('auto.web.accounts.CodebaseImportPanel.63773b8eb1', 'Checking…')
            : t('auto.web.accounts.CodebaseImportPanel.1da39ebba2', 'Check what the CRM has')}
        </Button>
        <Button
          disabled={!canCopy}
          onClick={() => setAsking(true)}
          title={
            canCopy
              ? undefined
              : t(
                  'auto.web.accounts.CodebaseImportPanel.2b18e82d93',
                  'Check first, so you see what a copy would do'
                )
          }
        >
          {busy === 'copy'
            ? t('auto.web.accounts.CodebaseImportPanel.3f1adf289a', 'Copying…')
            : t('auto.web.accounts.CodebaseImportPanel.885ad58b15', 'Copy to the new database')}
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
              {report.mode === 'copy'
                ? t('auto.web.accounts.CodebaseImportPanel.099b7ecb7c', 'Copied.')
                : t('auto.web.accounts.CodebaseImportPanel.fb49f317d1', 'The CRM has')}
            </span>{' '}
            {many(report.crm.codebases, 'codebase')} ({report.crm.live}{' '}
            {t('auto.web.accounts.CodebaseImportPanel.43ef39a0f6', 'live,')}
            {report.crm.retired}{' '}
            {t('auto.web.accounts.CodebaseImportPanel.1c09b03f64', 'retired),')}
            {report.crm.withEnv}{' '}
            {t('auto.web.accounts.CodebaseImportPanel.48d2d1c539', 'with a .env (')}
            {many(report.crm.envVars, 'variable')}
            {t('auto.web.accounts.CodebaseImportPanel.bf7f5bbeb8', ', counted and never copied),')}
            {many(report.crm.details, 'detail row')},{' '}
            {many(report.crm.platforms, 'platform account')}{' '}
            {t('auto.web.accounts.CodebaseImportPanel.2b816db922', 'with')}{' '}
            {many(report.crm.links, 'codebase link')}
            {t('auto.web.accounts.CodebaseImportPanel.17b1440a5c', ', about')}
            {kb(report.crm.bytes)}.
          </p>
          {report.crm.hiddenValues > 0 && (
            <p className="mt-1 text-body">
              {many(report.crm.hiddenValues, 'link or note')}{' '}
              {t(
                'auto.web.accounts.CodebaseImportPanel.d8c1ca9c9e',
                'looked like a secret and are kept only as "hidden".'
              )}
            </p>
          )}
          {report.plan ? (
            <>
              {report.mode === 'copy' && report.done ? (
                <p className="mt-1">
                  {t('auto.web.accounts.CodebaseImportPanel.513518743a', 'Written: codebases')}
                  {report.done.codebases.inserted}{' '}
                  {t('auto.web.accounts.CodebaseImportPanel.72835a9fb6', 'new,')}{' '}
                  {report.done.codebases.updated}{' '}
                  {t('auto.web.accounts.CodebaseImportPanel.7597757f9d', 'updated,')}
                  {report.done.codebases.unchanged}{' '}
                  {t(
                    'auto.web.accounts.CodebaseImportPanel.11ca14cabe',
                    'unchanged; platform accounts'
                  )}
                  {report.done.platforms.inserted}{' '}
                  {t('auto.web.accounts.CodebaseImportPanel.72835a9fb6', 'new,')}{' '}
                  {report.done.platforms.updated}{' '}
                  {t('auto.web.accounts.CodebaseImportPanel.7597757f9d', 'updated,')}
                  {report.done.platforms.unchanged}{' '}
                  {t('auto.web.accounts.CodebaseImportPanel.f55dafa81d', 'unchanged')}
                  {report.done.codebases.flaggedGone + report.done.platforms.flaggedGone
                    ? t(
                        'auto.web.accounts.CodebaseImportPanel.27ba4cfc65',
                        ', {{value0}} flagged as gone from the CRM',
                        {
                          value0:
                            report.done.codebases.flaggedGone + report.done.platforms.flaggedGone
                        }
                      )
                    : ''}{' '}
                  ({many(report.done.batches, 'batch', 'batches')}).
                </p>
              ) : (
                <p className="mt-1">
                  {t('auto.web.accounts.CodebaseImportPanel.af48635d6b', 'A copy would add')}
                  {report.plan.codebases.insert}{' '}
                  {t('auto.web.accounts.CodebaseImportPanel.9a68f39a3f', 'codebases and')}{' '}
                  {report.plan.platforms.insert}{' '}
                  {t(
                    'auto.web.accounts.CodebaseImportPanel.3871daa90a',
                    'platform accounts, update'
                  )}{' '}
                  {report.plan.codebases.update + report.plan.platforms.update}
                  {t('auto.web.accounts.CodebaseImportPanel.52be6b2fb0', ', and leave')}{' '}
                  {report.plan.codebases.unchanged + report.plan.platforms.unchanged}{' '}
                  {t('auto.web.accounts.CodebaseImportPanel.c134939f68', 'as they are.')}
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
        title={t('auto.web.accounts.CodebaseImportPanel.a0dce78409', "Copy the CRM's codebases?")}
        detail={`${many(todo, 'row')} will be written to the new database. No .env and no password is copied. The CRM is only read, and nothing is taken away. You can run it again.`}
        action="Copy"
        onConfirm={() => run(true)}
      />
    </section>
  )
}
