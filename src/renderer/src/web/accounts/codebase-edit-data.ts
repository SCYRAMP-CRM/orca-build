import { accountsFetch } from './api'
import { CODEBASES_URL } from './codebases-data'

// Codebase details slice: the codebase edit's call to the Server's own route (owner only). A failure is the Server's plain sentence; nothing is kept here.

export interface CodebaseForm {
  name: string
  repoUrl: string | null
  localPath: string
  description: string | null
  stack: string
  ownerName: string
  retired: boolean
  keepRepo: boolean
  keepDescription: boolean
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export async function updateCodebase(id: string, form: CodebaseForm): Promise<void> {
  let res: Response
  try {
    res = await accountsFetch(`${CODEBASES_URL}/${encodeURIComponent(id)}`, {
      method: 'PUT',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    })
  } catch {
    throw new Error("The main PC can't be reached right now.")
  }
  if (res.ok) return
  const data: unknown = await res.json().catch(() => null)
  if (res.status === 401 || (res.status === 403 && isObject(data) && data.code === 'admin-only'))
    throw new Error('This is for the owner of this app.')
  throw new Error(
    isObject(data) && typeof data.error === 'string'
      ? data.error
      : `The app answered ${res.status}.`
  )
}

/** Add codebase: a new codebase made in the app (the owner's; nothing is written to the CRM). */
export async function createCodebase(form: CodebaseForm): Promise<void> {
  let res: Response
  try {
    res = await accountsFetch(CODEBASES_URL, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    })
  } catch {
    throw new Error("The main PC can't be reached right now.")
  }
  if (res.ok) return
  const data: unknown = await res.json().catch(() => null)
  throw new Error(
    isObject(data) && typeof data.error === 'string'
      ? data.error
      : `The app answered ${res.status}.`
  )
}
