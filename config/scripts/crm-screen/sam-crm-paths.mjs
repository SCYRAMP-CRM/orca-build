export const SAM_CRM_BASE = '/sam-crm'
export const SAM_CRM_API = `${SAM_CRM_BASE}/api`
export const SAM_CRM_MANIFEST = 'assets/sam-crm.json'

export function inSamCrm(pathname) {
  return pathname === SAM_CRM_BASE || pathname.startsWith(`${SAM_CRM_BASE}/`)
}

export function inSamCrmApi(pathname) {
  return pathname === SAM_CRM_API || pathname.startsWith(`${SAM_CRM_API}/`)
}

export function samCrmShellUrl(url) {
  return `/?${new URLSearchParams({
    page: 'crm',
    path: (url.pathname.slice(SAM_CRM_BASE.length) || '/') + url.search
  })}`
}
