// Giving a setup to a person is off until the owner turns it on: a file `accounts-projects/gifts.json` with {"on": true} in the
// server's data folder. Without it (or if it is unreadable) nobody can sign in on the guest lane, the gifts routes answer "not
// found" and /accounts shows nothing to anyone but the owner. Read at most every few seconds.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ACCOUNTS_FOLDER } from './local-files'

export const GIFTS_SWITCH_FILE = 'gifts.json'
const RECHECK_MS = 3000

export function createGiftsSwitch(
  profile: string | undefined,
  now: () => number = Date.now
): () => boolean {
  let checkedAt = -Infinity
  let on = false
  return () => {
    if (!profile) {
      return false
    }
    if (now() - checkedAt >= RECHECK_MS) {
      checkedAt = now()
      try {
        const parsed = JSON.parse(
          readFileSync(join(profile, ACCOUNTS_FOLDER, GIFTS_SWITCH_FILE), 'utf8')
        ) as { on?: unknown }
        on = parsed.on === true
      } catch {
        on = false
      }
    }
    return on
  }
}
