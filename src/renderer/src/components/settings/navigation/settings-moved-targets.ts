import type { SettingsNavigationTarget } from './settings-navigation-types'

/** Claude's accounts moved from AI Provider Accounts to the Subscription page (Local tab). Every link that named the old
 *  place still lands on them: the status bar, the chat sign-in, the usage menu and the avatar note all go through here. */
const MOVED_ACCOUNTS_SECTION_IDS: ReadonlySet<string> = new Set(['accounts-claude'])

export function redirectMovedSettingsTarget(
  target: SettingsNavigationTarget
): SettingsNavigationTarget {
  if (
    target.pane === 'accounts' &&
    target.sectionId &&
    MOVED_ACCOUNTS_SECTION_IDS.has(target.sectionId)
  ) {
    return { ...target, pane: 'subscription' }
  }
  return target
}
