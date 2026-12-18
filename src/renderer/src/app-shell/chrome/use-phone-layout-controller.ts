import { useEffect, useRef } from 'react'
import { useAppStore } from '@/store/index'
import { usePhoneLayout } from '@/lib/phone-layout/phone-layout'
import { isSoftKeyboardDevice } from '@/lib/text-input/focus/touch-keyboard-focus'

/** The panel a phone shows over the chat: the chat list (left), the side panel (right) or none. */
export type PhonePanel = 'list' | 'right' | null

/** Which panel is open, given the two saved open flags (the list wins if both are somehow open). */
export function resolvePhonePanel(sidebarOpen: boolean, rightSidebarOpen: boolean): PhonePanel {
  if (sidebarOpen) {
    return 'list'
  }
  return rightSidebarOpen ? 'right' : null
}

/** When both flags are open, keep the one that just opened: one pane at a time. */
export function resolveOneAtATime(
  previous: { sidebarOpen: boolean; rightSidebarOpen: boolean },
  next: { sidebarOpen: boolean; rightSidebarOpen: boolean }
): 'close-list' | 'close-right' | null {
  if (!next.sidebarOpen || !next.rightSidebarOpen) {
    return null
  }
  return previous.rightSidebarOpen && !previous.sidebarOpen ? 'close-right' : 'close-list'
}

/** True when a tap landed on a chat row in the list, not on a menu or action button inside the row. */
export function isChatRowSelection(target: Element, listRoot: Element | null): boolean {
  const row = target.closest('[data-worktree-id]')
  if (!row || !listRoot?.contains(row)) {
    return false
  }
  const control = target.closest('button, a, [role="button"], [role="menuitem"], input')
  if (!control || control === row) {
    return true
  }
  // A button that only looks like the row (its main tap area) selects the chat; small actions do not.
  return !control.matches('[aria-haspopup], [data-slot="dropdown-menu-trigger"], [data-row-action]')
}

/**
 * Phone layout controller, web only. On a phone the chat list and the side panel are drawers over
 * the chat: both start closed, only one is open at a time, and choosing a chat closes the list.
 * The saved flags drive them, so everything else that reads those flags keeps working.
 */
export function usePhoneLayoutController(): { phone: boolean; panel: PhonePanel; closePanel: () => void } {
  const phone = usePhoneLayout()
  const sidebarOpen = useAppStore((s) => s.sidebarOpen)
  const rightSidebarOpen = useAppStore((s) => s.rightSidebarOpen)
  const ready = useAppStore((s) => s.persistedUIReady)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const previous = useRef({ sidebarOpen, rightSidebarOpen })

  useEffect(() => {
    const root = document.documentElement
    if (phone) {
      root.setAttribute('data-phone-layout', '')
    } else {
      root.removeAttribute('data-phone-layout')
    }
    return () => root.removeAttribute('data-phone-layout')
  }, [phone])

  // Both drawers start closed once the saved layout has loaded (and again if the device becomes a phone).
  useEffect(() => {
    if (!phone || !ready) {
      return
    }
    const state = useAppStore.getState()
    state.setSidebarOpen(false)
    state.setRightSidebarOpen(false)
    previous.current = { sidebarOpen: false, rightSidebarOpen: false }
  }, [phone, ready])

  useEffect(() => {
    if (!phone) {
      previous.current = { sidebarOpen, rightSidebarOpen }
      return
    }
    const action = resolveOneAtATime(previous.current, { sidebarOpen, rightSidebarOpen })
    previous.current = { sidebarOpen, rightSidebarOpen }
    if (action === 'close-list') {
      useAppStore.getState().setSidebarOpen(false)
    } else if (action === 'close-right') {
      useAppStore.getState().setRightSidebarOpen(false)
    }
  }, [phone, sidebarOpen, rightSidebarOpen])

  // Opening another chat by any route (list, search, new chat) closes the list.
  const lastWorktree = useRef(activeWorktreeId)
  useEffect(() => {
    const changed = lastWorktree.current !== activeWorktreeId
    lastWorktree.current = activeWorktreeId
    if (phone && changed && useAppStore.getState().sidebarOpen) {
      useAppStore.getState().setSidebarOpen(false)
    }
  }, [phone, activeWorktreeId])

  // Tapping the chat that is already open must close the list too.
  useEffect(() => {
    if (!phone) {
      return
    }
    const onClick = (event: MouseEvent): void => {
      const target = event.target
      if (!(target instanceof Element) || !useAppStore.getState().sidebarOpen) {
        return
      }
      const listRoot = document.querySelector('[data-app-left-column]')
      if (isChatRowSelection(target, listRoot)) {
        useAppStore.getState().setSidebarOpen(false)
      }
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [phone])

  // The software keyboard hides the bottom bars so the message box stays visible above it.
  useEffect(() => {
    if (!phone || !isSoftKeyboardDevice()) {
      return
    }
    const root = document.documentElement
    const isEditable = (el: Element | null): boolean =>
      !!el &&
      (el instanceof HTMLTextAreaElement ||
        (el instanceof HTMLInputElement && !/^(button|checkbox|radio|submit|range|file)$/.test(el.type)) ||
        (el instanceof HTMLElement && el.isContentEditable))
    const update = (): void => {
      if (isEditable(document.activeElement)) {
        root.setAttribute('data-phone-keyboard', '')
      } else {
        root.removeAttribute('data-phone-keyboard')
      }
    }
    const afterFocusOut = (): void => void window.setTimeout(update, 0)
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', afterFocusOut)
    update()
    return () => {
      document.removeEventListener('focusin', update)
      document.removeEventListener('focusout', afterFocusOut)
      root.removeAttribute('data-phone-keyboard')
    }
  }, [phone])

  const panel = phone ? resolvePhonePanel(sidebarOpen, rightSidebarOpen) : null
  // phone-layout.css shows the open panel as a drawer from this attribute.
  useEffect(() => {
    const root = document.documentElement
    if (panel) {
      root.setAttribute('data-phone-panel', panel)
    } else {
      root.removeAttribute('data-phone-panel')
    }
    return () => root.removeAttribute('data-phone-panel')
  }, [panel])
  const closePanel = (): void => {
    const state = useAppStore.getState()
    state.setSidebarOpen(false)
    state.setRightSidebarOpen(false)
  }
  return { phone, panel, closePanel }
}
