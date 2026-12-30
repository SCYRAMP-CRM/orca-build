// Whether the Assistant has any part in this Orca. Light on purpose: the host's RPC guard asks it on every call.
import { assistantSettingsEverSaved } from '../bot-assistant-settings'
import { assistantBookHasWork } from './assistant-book'

/** Whether the Assistant has any part in this Orca: its switch was ever touched (its settings file exists,
 *  also after the switch went off, because a worker may still run), or its book holds anything. When it
 *  has none, nothing of it touches a chat, a worker or a start: Orca behaves as if it were not built, and
 *  not even the bots' roster is read. */
export function assistantInUse(_runtime?: unknown): boolean {
  if (assistantSettingsEverSaved()) {
    return true
  }
  try {
    return assistantBookHasWork()
  } catch {
    // No data folder to read (a host that has none yet): the Assistant has no part here.
    return false
  }
}
