import { toast } from 'sonner'
import type { Translate } from '@/i18n/use-translate'
import { applySnapshot, currentSnapshot } from './layout-store'
import { sameSnapshot, type LayoutSnapshot } from './layout-model'
import { useChatLayoutsStore } from './chat-layouts-local'
import type { SaveFailure, SavedLayout } from './chat-layouts-store'

const OFFER_MS = 12_000

export function failureText(t: Translate, failure: SaveFailure): string {
  switch (failure) {
    case 'conflict':
      return t(
        'components.layoutPage.failConflict',
        'Not saved: this layout was changed in another tab first. The list is up to date now; press Override again to replace it.'
      )
    case 'refused':
      return t(
        'components.layoutPage.failRefused',
        'Not saved: too many saved layouts, or the layout is gone.'
      )
    case 'wait':
      return t(
        'components.layoutPage.failWait',
        'Not saved yet: still checking who is signed in here. Try again in a moment.'
      )
    default:
      return t(
        'components.layoutPage.failStorage',
        'Not saved: this browser cannot keep layouts (its storage is full or blocked). The screens still work.'
      )
  }
}

/**
 * Opens a saved layout at once, without a question. What was on screen is kept for a short "Go back", which restores
 * exactly that, including which layout was in use.
 */
export function openSavedLayout(t: Translate, layout: SavedLayout): void {
  const store = useChatLayoutsStore.getState()
  const before = currentSnapshot()
  const beforeActive = store.activeId
  applySnapshot(layout.snapshot)
  store.setActive(layout.id)
  toast(t('components.layoutPage.opened', 'Opened “{{name}}”', { name: layout.name }), {
    duration: OFFER_MS,
    action: {
      label: t('components.layoutPage.goBack', 'Go back'),
      onClick: () => {
        applySnapshot(before)
        useChatLayoutsStore.getState().setActive(beforeActive)
      }
    }
  })
}

/** Saves what is on screen over a layout, with a short Undo because it replaces the saved one. */
export async function overrideSavedLayout(
  t: Translate,
  layout: SavedLayout,
  snapshot: LayoutSnapshot = currentSnapshot()
): Promise<SaveFailure | null> {
  const beforeActive = useChatLayoutsStore.getState().activeId
  const result = await useChatLayoutsStore.getState().override(layout.id, snapshot)
  if (!result.ok) {
    return result.failure
  }
  const afterRev = useChatLayoutsStore.getState().layouts.find((l) => l.id === layout.id)?.rev ?? 0
  toast(t('components.layoutPage.overridden', 'Saved over “{{name}}”', { name: layout.name }), {
    duration: OFFER_MS,
    action: {
      label: t('components.layoutPage.undo', 'Undo'),
      onClick: () => {
        void useChatLayoutsStore
          .getState()
          .restore(result.value, afterRev)
          .then((back) => {
            if (back.ok) {
              // The layout that was in use before the Override is the one in use again.
              useChatLayoutsStore.getState().setActive(beforeActive)
            } else {
              toast.error(failureText(t, back.failure))
            }
          })
      }
    }
  })
  return null
}

export function layoutDiffers(layout: SavedLayout | undefined): boolean {
  return layout ? !sameSnapshot(currentSnapshot(), layout.snapshot) : false
}
