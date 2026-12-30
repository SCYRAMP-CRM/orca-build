import { Switch } from './ui/switch'
import { setShowDisabled, useShowDisabled, type DisabledSurface } from './disabled-view'
import { humanOnly, refuseUntrusted } from './human-guard'
import { useTranslate } from '@/i18n/use-translate'

// holds this file to it, and its census says the setter is used only here.
export function ShowDisabledSwitch({ surface }: { surface: DisabledSurface }) {
  const t = useTranslate()
  const on = useShowDisabled(surface)
  const id = `show-disabled-${surface}`
  return (
    <div {...humanOnly} data-show-disabled={surface} className="inline-flex items-center gap-2">
      <Switch
        id={id}
        checked={on}
        onCheckedChange={(next) => setShowDisabled(surface, next)}
        onClick={refuseUntrusted}
      />
      <label htmlFor={id} onClick={refuseUntrusted} className="text-body-sm text-ink">
        {t('auto.web.accounts.ShowDisabledSwitch.614798cb64', 'Show disabled')}
      </label>
    </div>
  )
}
