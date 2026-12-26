import { useEffect, useRef, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useLocalEntryProfile } from '../direct-entry/local-entry-profile'
import { refreshCrmBrowserProfile, useCrmBrowserProfile } from './crm-profile-store'
import { SAM_CRM_BASE, samCrmPath, samCrmUrl } from './sam-crm-route'

export function SamCrmApp({ toggleTools }: { toggleTools: () => void }): React.JSX.Element {
  // Orca Dev's connector has its own CRM sign-in; Orca Build's server uses the localhost sign-in, so there is one only.
  const gated = useCrmBrowserProfile()
  const local = useLocalEntryProfile()
  const storageScope = gated?.storageScope ?? local?.storageScope
  const t = useTranslate()
  return storageScope ? (
    <SamCrmFrame key={storageScope} storageScope={storageScope} toggleTools={toggleTools} />
  ) : (
    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
      {t('web.crm.guard.checking', 'Checking CRM sign-in…')}
    </div>
  )
}

function SamCrmFrame({
  storageScope,
  toggleTools
}: {
  storageScope: string
  toggleTools: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const frame = useRef<HTMLIFrameElement>(null)
  const [src] = useState(() => {
    const params = new URLSearchParams(location.search)
    const view = params.get('view')
    const path = params.get('path') ?? (view && /^[a-z0-9-]+$/.test(view) ? `/${view}` : null)
    return SAM_CRM_BASE + samCrmPath(path) + (path && !path.includes('#') ? location.hash : '')
  })

  useEffect(() => {
    const onMessage = (event: MessageEvent): void => {
      const child = frame.current?.contentWindow
      if (
        !child ||
        event.source !== child ||
        event.origin !== location.origin ||
        event.data?.source !== 'sam-crm'
      ) {
        return
      }
      if (event.data.kind === 'tools') {
        toggleTools()
      } else if (event.data.kind === 'session') {
        void refreshCrmBrowserProfile()
      } else if (event.data.kind === 'route') {
        try {
          const { pathname, search, hash } = child.location
          if (!pathname.startsWith(`${SAM_CRM_BASE}/`)) {
            return
          }
          const inner = samCrmPath(pathname.slice(SAM_CRM_BASE.length) + search + hash)
          history.replaceState(history.state, '', samCrmUrl(location.pathname, inner))
        } catch {
          // The frame may have followed an external link after sending the message.
        }
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [toggleTools])

  useEffect(() => {
    const previous = document.title
    document.title = 'CRM | Orca'
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <iframe
      ref={frame}
      name={`sam-crm:${storageScope}`}
      className="block h-full w-full border-0"
      title={t('web.routes.crm', 'CRM')}
      src={src}
      sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads"
    />
  )
}
