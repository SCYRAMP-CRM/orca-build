import { useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { useTouchKeyDevice } from '@/lib/phone-layout/phone-layout'
import { promptInstall, useInstallState, type InstallState } from './web-app-install'

const NOTE_CLASS = 'max-w-64 px-2 py-1.5 text-xs leading-5 text-muted-foreground'

function useInstallTexts(): {
  action: string
  steps: string
  sentences: Record<'insecure' | 'not-offered' | 'unsupported', string>
} {
  const t = useTranslate()
  return {
    action: t('web.install.action', 'Install app'),
    steps: t('web.install.iosSteps', 'Tap Share, then Add to Home Screen.'),
    sentences: {
      insecure: t(
        'web.install.insecure',
        'Orca can be installed only from a secure (https) address. This one is plain http.'
      ),
      'not-offered': t(
        'web.install.notOffered',
        'Your browser is not offering to install Orca right now. Try its menu, then Install app.'
      ),
      unsupported: t(
        'web.install.unsupported',
        'This browser cannot install Orca as an app. Chrome on Android and Safari on iPhone can.'
      )
    }
  }
}

/**
 * Only where the main pointer is a finger, whatever the width (a phone, an unfolded foldable, a tablet), and only in the web
 * client: a computer with a mouse and the desktop shell never show an install control. The layout itself is not changed.
 */
function useShownInstallState(): InstallState {
  const touch = useTouchKeyDevice()
  const state = useInstallState()
  return touch && isWebClientLocation() ? state : 'hidden'
}

/** An item of the account menu (the avatar in the bottom bar). Nothing at all when there is nothing to offer. */
export function InstallAppMenuItem(): React.JSX.Element | null {
  const state = useShownInstallState()
  const texts = useInstallTexts()
  const [stepsOpen, setStepsOpen] = useState(false)
  if (state === 'hidden') {
    return null
  }
  if (state === 'prompt') {
    return (
      <DropdownMenuItem data-install-app="" onSelect={() => void promptInstall()}>
        <Download aria-hidden />
        {texts.action}
      </DropdownMenuItem>
    )
  }
  if (state === 'ios-steps') {
    return (
      <>
        <DropdownMenuItem
          data-install-app=""
          onSelect={(event) => {
            // The menu stays open so the steps appear right under the item.
            event.preventDefault()
            setStepsOpen((open) => !open)
          }}
        >
          <Download aria-hidden />
          {texts.action}
        </DropdownMenuItem>
        {stepsOpen ? (
          <p role="note" data-install-note="" className={NOTE_CLASS}>
            {texts.steps}
          </p>
        ) : null}
      </>
    )
  }
  return (
    <p role="note" data-install-note="" className={NOTE_CLASS}>
      {texts.sentences[state]}
    </p>
  )
}

/** The same offer under the sign-in form, so the app can be installed before signing in. */
export function InstallAppLine(): React.JSX.Element | null {
  const state = useShownInstallState()
  const texts = useInstallTexts()
  const [stepsOpen, setStepsOpen] = useState(false)
  if (state === 'hidden') {
    return null
  }
  if (state === 'prompt' || state === 'ios-steps') {
    return (
      <div className="grid gap-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-install-app=""
          onClick={() =>
            state === 'prompt' ? void promptInstall() : setStepsOpen((open) => !open)
          }
        >
          <Download aria-hidden />
          {texts.action}
        </Button>
        {state === 'ios-steps' && stepsOpen ? (
          <p role="note" data-install-note="" className="text-center text-xs text-muted-foreground">
            {texts.steps}
          </p>
        ) : null}
      </div>
    )
  }
  return (
    <p role="note" data-install-note="" className="text-center text-xs text-muted-foreground">
      {texts.sentences[state]}
    </p>
  )
}
