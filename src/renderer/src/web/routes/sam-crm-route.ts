import { webRouteUrl } from './web-route'

export const SAM_CRM_BASE = '/sam-crm'

export function samCrmEnabled(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.querySelector('meta[name="orca-sam-crm"][content="dev"]') !== null
  )
}

export function samCrmPath(raw: string | null): string {
  if (!raw?.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) {
    return '/dashboard'
  }
  const url = new URL(raw, window.location.origin)
  if (/^\/(?:api|_next)(?:\/|$)/.test(url.pathname)) {
    return '/dashboard'
  }
  return url.pathname + url.search + url.hash
}

export function samCrmUrl(pathname: string, path: string): string {
  const base = webRouteUrl(pathname, 'crm')
  return path === '/dashboard' ? base : `${base}&${new URLSearchParams({ path })}`
}
