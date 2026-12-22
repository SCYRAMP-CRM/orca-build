// The right sidebar's own shortcuts: opening and closing it, and its Issues panel.
import { toggleAllIssues, toggleChatIssues } from '@/components/bots/items/issues-panel-state'
import { canShowRightSidebarForView } from '@/components/right-sidebar/visibility/right-sidebar-visibility'
import type { KeybindingActionId } from '../../../../shared/keybindings/types'
import type { AppShortcutState, ShortcutDispatchInput } from './app-command-handlers'

export function sidebarShortcutHandlers(
  claim: (actionId: KeybindingActionId, run: () => void) => boolean,
  activeView: AppShortcutState['activeView'],
  input: ShortcutDispatchInput | undefined,
  toggleSidebar: () => void
): [KeybindingActionId, () => boolean][] {
  return [
    [
      'sidebar.right.toggle',
      () =>
        canShowRightSidebarForView(activeView)
          ? claim('sidebar.right.toggle', () => {
              // Ctrl+L (a chord without Alt) asks for this chat's issues; Alt+T, buttons and
              // commands only open and close the sidebar.
              if (!input || input.altKey || !toggleChatIssues()) {
                toggleSidebar()
              }
            })
          : false
    ],
    [
      'sidebar.issues.all',
      () =>
        canShowRightSidebarForView(activeView)
          ? claim('sidebar.issues.all', () => void toggleAllIssues())
          : false
    ]
  ]
}
