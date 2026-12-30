// Giving a setup to a person is off until the owner turns it on: a file `accounts-projects/gifts.json` with {"on": true} in the
// server's data folder. Without it (or if it is unreadable) nobody can sign in on the guest lane, the gifts routes answer "not
// found" and /accounts shows nothing to anyone but the owner. Read at most every few seconds.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ACCOUNTS_FOLDER } from './local-files'

export const GIFTS_SWITCH_FILE = 'gifts.json'
const RECHECK_MS = 3000

export function createGiftsSwitch(
  profile: string | undefined,
  now: () => number = Date.now
): () => Promise<boolean> {
  let checkedAt = -Infinity
  let on = false
  let pending: Promise<boolean> | null = null
  return async () => {
    if (!profile) {
      return false
    }
    if (pending) {
      return pending
    }
    if (now() - checkedAt >= RECHECK_MS) {
      checkedAt = now()
      pending = readFile(join(profile, ACCOUNTS_FOLDER, GIFTS_SWITCH_FILE), 'utf8')
        .then((text) => {
          const parsed: { on?: unknown } | null = JSON.parse(text)
          return parsed?.on === true
        })
        .catch(() => false)
      try {
        on = await pending
      } finally {
        pending = null
      }
    }
    return on
  }
}
