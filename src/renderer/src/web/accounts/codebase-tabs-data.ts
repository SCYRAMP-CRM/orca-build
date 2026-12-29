import { accountsFetch } from './api'
import type { TabSection, TabsAnswer } from '../../../../shared/accounts-tabs/codebase-tabs'

// keeps a value, logs one, or puts one in an address.

const BASE = ''

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

async function call<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await accountsFetch(BASE + path, {
      method,
      cache: 'no-store',
      headers: method === 'GET' ? undefined : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {})
    })
  } catch {
    throw new Error("The main PC can't be reached right now.")
  }
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const said = isObject(data) && typeof data.error === 'string' ? data.error : null
    if (res.status === 401 && isObject(data) && data.code === 'sign-in')
      throw new Error('Sign in through CRM on this app page to see this.')
    if (res.status === 401 || (res.status === 403 && isObject(data) && data.code === 'admin-only'))
      throw new Error('This is for the owner of this app.')
    throw new Error(said ?? `The app answered ${res.status}.`)
  }
  if (!isObject(data))
    throw new Error('The app answered with something this page does not understand.')
  return data as T
}

export const loadTabs = (codebaseId: string, disabled = false) =>
  call<TabsAnswer>(
    'GET',
    `/codebases/${encodeURIComponent(codebaseId)}/tabs${disabled ? '?disabled=1' : ''}`
  )
export const saveSection = (codebaseId: string, section: TabSection, description: string) =>
  call<{ section: TabSection; description: string }>(
    'PUT',
    `/codebases/${encodeURIComponent(codebaseId)}/sections/${section}`,
    { description }
  )
export const addLink = (
  codebaseId: string,
  input: {
    section: TabSection
    label: string
    url: string
    description: string
    accountId?: string | null
  }
) => call<{ id: string }>('POST', `/codebases/${encodeURIComponent(codebaseId)}/links`, input)
export const updateLink = (
  linkId: string,
  input: { label: string; url: string; description: string; accountId?: string | null }
) => call<{ ok: true }>('PUT', `/links/${encodeURIComponent(linkId)}`, input)
export const disableLink = (linkId: string) =>
  call<{ ok: true }>('POST', `/links/${encodeURIComponent(linkId)}/disable`)
export const enableLink = (linkId: string) =>
  call<{ ok: true }>('POST', `/links/${encodeURIComponent(linkId)}/enable`)
export const addSubset = (codebaseId: string, name: string) =>
  call<{ id: string }>('POST', `/codebases/${encodeURIComponent(codebaseId)}/subsets`, { name })
export const renameSubset = (subsetId: string, name: string) =>
  call<{ ok: true }>('PUT', `/subsets/${encodeURIComponent(subsetId)}`, { name })
export const disableSubset = (subsetId: string) =>
  call<{ ok: true }>('POST', `/subsets/${encodeURIComponent(subsetId)}/disable`)
export const enableSubset = (subsetId: string) =>
  call<{ ok: true }>('POST', `/subsets/${encodeURIComponent(subsetId)}/enable`)
export const addVar = (subsetId: string, name: string, value: string) =>
  call<{ id: string }>('POST', `/subsets/${encodeURIComponent(subsetId)}/vars`, { name, value })
export const addEnv = (
  codebaseId: string,
  environment: string,
  vars: { name: string; value: string }[]
) =>
  call<{
    subsetId: string
    created: boolean
    added: string[]
    skipped: { name: string; why: string }[]
  }>('POST', `/codebases/${encodeURIComponent(codebaseId)}/env`, { environment, vars })
export const updateVar = (varId: string, patch: { name?: string; value?: string }) =>
  call<{ ok: true }>('PUT', `/vars/${encodeURIComponent(varId)}`, patch)
export const disableVar = (varId: string) =>
  call<{ ok: true }>('POST', `/vars/${encodeURIComponent(varId)}/disable`)
export const enableVar = (varId: string) =>
  call<{ ok: true }>('POST', `/vars/${encodeURIComponent(varId)}/enable`)
export const revealVar = (varId: string) =>
  call<{ value: string }>('POST', `/vars/${encodeURIComponent(varId)}/reveal`)
export const revealSet = (subsetId: string) =>
  call<{ values: Record<string, string>; unreadable: string[] }>(
    'POST',
    `/subsets/${encodeURIComponent(subsetId)}/reveal`
  )
