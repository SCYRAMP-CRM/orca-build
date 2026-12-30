import { Switch } from './ui/switch'
import { setShowEnvValues, useShowEnvValues } from './codebase-env-show'
import { setShowAllEnvSets, useShowAllEnvSets } from './codebase-env-view'
import { humanOnly, refuseUntrusted } from './human-guard'
import { useTranslate } from '@/i18n/use-translate'

// The whole row is human-only (the driver's hands refuse the switch AND its label: a click on a label is a click on the control it names), and both refuse a click that is not a person's (a script's click on the
// label would otherwise be passed on to the switch by the browser). The class guard (fence-scan.mjs, rule 7) holds the row to this.
export function CodebaseEnvSetting() {
  const t = useTranslate()
  const on = useShowEnvValues()
  const all = useShowAllEnvSets()
  return (
    <>
      <div {...humanOnly} className="mb-4 flex items-start gap-3">
        <Switch
          id="codebase-env-show"
          checked={on}
          onCheckedChange={setShowEnvValues}
          onClick={refuseUntrusted}
          className="mt-0.5"
        />
        <div className="flex flex-col gap-1">
          <label
            htmlFor="codebase-env-show"
            onClick={refuseUntrusted}
            className="text-body-md text-ink"
          >
            {t(
              'auto.web.accounts.CodebaseEnvSetting.dcb4cd23b5',
              'Show variable values without tapping'
            )}
          </label>
          <p className="max-w-[64ch] text-body-sm text-body">
            {t(
              'auto.web.accounts.CodebaseEnvSetting.883b26a58d',
              "Off: a variable's value is dots until you tap Show (or Show all on a set). On: the Env tab shows every value for you and keeps them on screen, so anyone who can see your screen, or a screenshot of it, can read them. Kept on this device only."
            )}
          </p>
        </div>
      </div>
      <div {...humanOnly} className="mb-4 flex items-start gap-3">
        <Switch
          id="codebase-env-all"
          checked={all}
          onCheckedChange={setShowAllEnvSets}
          onClick={refuseUntrusted}
          className="mt-0.5"
        />
        <div className="flex flex-col gap-1">
          <label
            htmlFor="codebase-env-all"
            onClick={refuseUntrusted}
            className="text-body-md text-ink"
          >
            {t(
              'auto.web.accounts.CodebaseEnvSetting.b52f99c636',
              'Show every environment on the Env tab at once'
            )}
          </label>
          <p className="max-w-[64ch] text-body-sm text-body">
            {t(
              'auto.web.accounts.CodebaseEnvSetting.9388e3bb33',
              'Off: the Env tab shows one environment at a time, chosen from a box at the top, so there is nothing to scroll past. On: every environment (Backend Dev, Backend Prod, Frontend Dev ...) is stacked on the page, the way it was before. Kept on this device only.'
            )}
          </p>
        </div>
      </div>
    </>
  )
}
