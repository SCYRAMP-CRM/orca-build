import type {
  GiftBody,
  GiftRow,
  PersonRow
} from '../../../../shared/accounts-page/accounts-gifts-types'
import { accountsFetch } from './api'

// Giving a setup to a person: the owner's calls. A gift is made of ids and names; no value is in any of these answers or bodies.

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await accountsFetch(path, {
      method,
      headers: method === 'GET' ? undefined : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {})
    })
  } catch {
    throw new Error("The main PC can't be reached right now.")
  }
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const said = isObject(data) ? (data.message ?? data.error) : null
    if (res.status === 401 || res.status === 403)
      throw new Error('This is for the owner of this app.')
    throw new Error(typeof said === 'string' && said ? said : `The app answered ${res.status}.`)
  }
  if (!isObject(data))
    throw new Error('The app answered with something this page does not understand.')
  return data as T
}

export const loadPeople = () =>
  call<{ people: PersonRow[] }>('GET', '/people').then((a) => a.people)
export const loadGifts = () => call<{ gifts: GiftRow[] }>('GET', '/gifts').then((a) => a.gifts)
export const giveSetup = (body: GiftBody) => call<GiftRow>('POST', '/gifts', body)
export const takeBackGift = (id: string) =>
  call<GiftRow>('POST', `/gifts/${encodeURIComponent(id)}/take-back`)
