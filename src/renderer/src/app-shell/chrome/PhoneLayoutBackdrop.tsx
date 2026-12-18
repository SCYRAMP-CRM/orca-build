import { useTranslate } from '@/i18n/use-translate'

/** The dimmed area beside an open phone drawer or panel; a tap on it closes the drawer or panel. */
export function PhoneLayoutBackdrop({ onClose }: { onClose: () => void }): React.JSX.Element {
  const t = useTranslate()
  return (
    <button
      type="button"
      className="phone-layout-backdrop"
      aria-label={t('phoneLayout.closePanel', 'Close panel')}
      onClick={onClose}
    />
  )
}
