import { useCallback, useEffect, useState } from 'react'
import type {
  OwnerState,
  StatusAnswer
} from '../../../../shared/accounts-page/accounts-connection-types'
import { accountsFetch } from './api'
import { translate } from '@/i18n/i18n'

// What the server says about this browser and the database: who it is, and which screen the owner has (the first-use screens, or the page itself).

export type OwnerStatus = {
  role: 'owner'
  ownerName: string
  giftsOn?: boolean
  giftAddress?: { opened: string | null; known: string[] }
} & OwnerState
export type StatusData =
  | { kind: 'loading' }
  | { kind: 'owner'; status: OwnerStatus }
  | { kind: 'not-owner' }
  | { kind: 'signed-out' }
  | { kind: 'off' }
  | { kind: 'down'; message: string }

export async function loadStatus(): Promise<StatusData> {
  let res: Response
  try {
    res = await accountsFetch('/status')
  } catch {
    return {
      kind: 'down',
      message: translate(
        'auto.web.accounts.AccountsStatus.d49f6207b2',
        "The main PC can't be reached right now."
      )
    }
  }
  const body: unknown = await res.json().catch(() => null)
  const code =
    typeof body === 'object' && body !== null ? (body as { code?: unknown }).code : undefined
  if (res.ok && typeof body === 'object' && body !== null) {
    const answer = body as StatusAnswer
    if (answer.role === 'owner') return { kind: 'owner', status: answer as OwnerStatus }
    return { kind: 'not-owner' }
  }
  if (res.status === 401 && code === 'sign_in_required') return { kind: 'signed-out' }
  if (res.status === 403 || res.status === 401) return { kind: 'not-owner' }
  if (code === 'page_off' || res.status === 404) return { kind: 'off' }
  return {
    kind: 'down',
    message: translate(
      'auto.web.accounts.AccountsStatus.d51f0f64ab',
      'The app answered {{value0}}.',
      { value0: res.status }
    )
  }
}

/** The status, asked when the page opens and again on reload(). */
export function useAccountsStatus(): { data: StatusData; reload: () => void } {
  const [data, setData] = useState<StatusData>({ kind: 'loading' })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let current = true
    void loadStatus().then((a) => {
      if (current) setData(a)
    })
    return () => {
      current = false
    }
  }, [tick])
  const reload = useCallback(() => setTick((n) => n + 1), [])
  return { data, reload }
}
