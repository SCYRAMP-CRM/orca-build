import {
  localEntryCrmScreens,
  localEntryCrmScreensPending
} from '../direct-entry/local-entry-profile'
import { webRouteUrl } from './web-route'

export const SAM_CRM_BASE = '/sam-crm'
export const SAM_CRM_GOALS_PATH = '/goals'
/** Sent on the window when the address moves inside the CRM screens (the page only replaces it, so nothing else would say). */
export const SAM_CRM_ADDRESS_EVENT = 'orca-sam-crm-address'

export function samCrmEnabled(): boolean {
  return (
    (typeof document !== 'undefined' &&
      document.querySelector('meta[name="orca-sam-crm"][content="dev"]') !== null) ||
    // Orca Build: this computer's own server serves the CRM screens (the switch file crm-screens.json).
    localEntryCrmScreens()
  )
}

/** Orca Build, just after a fresh load: the host has not yet said whether it serves the CRM screens. */
export const samCrmUndecided = (): boolean => !samCrmEnabled() && localEntryCrmScreensPending()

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

/** The CRM page an address asks for: `path`, or a bare `view` name, else the start page. */
export function samCrmRequestedPath(search: string): string {
  const params = new URLSearchParams(search)
  const view = params.get('view')
  return samCrmPath(params.get('path') ?? (view && /^[a-z0-9-]+$/.test(view) ? `/${view}` : null))
}

/** True when the address is the CRM's Goals page (or a page under it). */
export function samCrmGoalsAddress(search: string): boolean {
  const params = new URLSearchParams(search)
  if (params.get('page') !== 'crm') {
    return false
  }
  const { pathname } = new URL(samCrmRequestedPath(search), window.location.origin)
  return pathname === SAM_CRM_GOALS_PATH || pathname.startsWith(`${SAM_CRM_GOALS_PATH}/`)
}
