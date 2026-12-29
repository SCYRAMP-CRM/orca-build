import '../assets/main.css'

import { Suspense, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import ReactDOM from 'react-dom/client'
import { useTranslation } from 'react-i18next'
import { RecoverableRenderErrorBoundary } from '../components/error-boundaries/RecoverableRenderErrorBoundary'
import { readStoredWebRuntimeEnvironment } from './pairing/web-runtime-environment'
import { installWebPreloadApi } from './web-preload-api'
import { installEntryBindFetch } from './direct-entry/local-entry-bind'
import { initWebDeviceKeySupport } from './runtime/security/web-device-key-support'
import { WebPairingSecurityNotice } from './pairing/WebPairingSecurityNotice'
import { AddThisDevicePrompt } from './routes/AddThisDevicePrompt'
import { I18nProvider } from '../i18n/I18nProvider'
import { useTranslate } from '@/i18n/use-translate'
import { installOsFileDropCancellationGuard } from '../lib/files/drop/os-file-drop-cancellation-guard'
import { installBodyOverlayAttributes } from '../lib/overlay-interaction/body-overlay-attributes'
import { installAppKeyboardRouter } from '../lib/keyboard/app-keyboard-router'
import { IS_LOCAL_WEB_PREVIEW } from './web-local-preview'
import { WebRouteShell } from './routes/WebRouteShell'
import { WebAccessGate } from './routes/WebAccessGate'
import { canonicalizeWebClientLocation } from './routes/web-route'
import { WebDirectEntry } from './direct-entry/WebDirectEntry'
import { CrmBrowserGuard } from './routes/CrmBrowserGuard'
import { DevShareEntry } from './routes/DevShareEntry'
import { OpenChatFromLink } from '../components/sidebar/other-computers/OpenChatFromLink'
import { installThemeColorSync } from './install/web-app-theme-color'
import { readRunningAppFlavorFromPage } from '../../../shared/app-brand/app-brand'

// Why: the Home and Orca paths do not end in /web-index.html, so path-based web detection would miss them.
;(window as unknown as { __ORCA_WEB_CLIENT__?: boolean }).__ORCA_WEB_CLIENT__ = true
// Which app this is (Dev or Build) comes from the page the host served; read it before anything draws a name.
readRunningAppFlavorFromPage(document)
canonicalizeWebClientLocation(window.location, window.history)

installEntryBindFetch()
installThemeColorSync()
const disposeOsFileDropGuard = installOsFileDropCancellationGuard()
import.meta.hot?.dispose(disposeOsFileDropGuard)
const disposeBodyOverlayAttributes = installBodyOverlayAttributes()
import.meta.hot?.dispose(disposeBodyOverlayAttributes)
installAppKeyboardRouter()
const App = lazy(() => import('../App'))

function WebApp(): React.JSX.Element {
  installWebPreloadApi()
  return (
    <Suspense fallback={<div className="min-h-full bg-background" />}>
      <OpenChatFromLink />
      <App />
    </Suspense>
  )
}

function WebRoot(): React.JSX.Element {
  // Why: a browser that already holds a connection uses it; one that holds none gets the host's own entry, which connects it,
  // shows the CRM sign-in, or says plainly what is wrong. There is no place to type a pairing code here.
  const [hasEnvironment, setHasEnvironment] = useState(() => readStoredWebRuntimeEnvironment() !== null)

  if (!hasEnvironment) {
    return <WebDirectEntry onConnected={() => setHasEnvironment(true)} />
  }

  return (
    <>
      <WebAccessGate>
        <WebApp />
      </WebAccessGate>
      <WebPairingSecurityNotice />
      <AddThisDevicePrompt />
    </>
  )
}

function WebRootBoundary(): React.JSX.Element {
  const t = useTranslate()
  useTranslation()
  return (
    <RecoverableRenderErrorBoundary
      boundaryId="web.root"
      surface="web-root"
      title={t('app.recoverableError.webTitle', 'Orca web hit a renderer error.')}
      description={t(
        'app.recoverableError.webDescription',
        'Retry the web client or reconnect to the paired runtime.'
      )}
    >
      <WebRouteShell
        orca={
          IS_LOCAL_WEB_PREVIEW ? (
            <WebApp />
          ) : (
            <DevShareEntry>
              <WebRoot />
            </DevShareEntry>
          )
        }
      />
    </RecoverableRenderErrorBoundary>
  )
}

// Why await: where a new pairing may be stored depends on what this browser can keep secret.
const startup = IS_LOCAL_WEB_PREVIEW ? Promise.resolve() : initWebDeviceKeySupport()
void startup
  .catch((error: unknown) => console.warn('[web] Device key probe failed', error))
  .finally(() => {
    ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
      <I18nProvider>
        <CrmBrowserGuard>
          <WebRootBoundary />
        </CrmBrowserGuard>
      </I18nProvider>
    )
  })

// Prime WebGL here because web hosts terminals too; dynamic import keeps the App/pane-manager graph out of startup.
void import('../lib/pane-manager/terminal-rendering/pane-webgl-renderer')
  .then(() => import('../lib/pane-manager/terminal-rendering/terminal-webgl-addon-loader'))
  .then(({ primeTerminalWebglAddon }) => primeTerminalWebglAddon())
