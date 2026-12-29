import { useEffect, useLayoutEffect, useRef } from 'react'
import { createBackClose, type BackClose } from '../../../../shared/accounts-tabs/back-close'

/** The phone's Back button (and the browser's) closes the modal like its cross: one extra history entry while it is open (shared/back-close.ts), taken off again when it closes some other way. `mark` names that entry, so a second layer over a first (a full view over a page that has its own) keeps its own and Back closes the top one first. */
export function useBackToClose(open: boolean, close: () => void, mark?: string) {
  const ctl = useRef<BackClose | null>(null)
  const openNow = useRef(open)
  const closeNow = useRef(close)
  useEffect(() => {
    openNow.current = open
    closeNow.current = close
  })
  useEffect(() => {
    const c = createBackClose({
      history: window.history,
      href: () => window.location.href,
      isOpen: () => openNow.current,
      close: () => closeNow.current(),
      mark
    })
    ctl.current = c
    const onPop = () => c.onPop()
    window.addEventListener('popstate', onPop)
    return () => {
      // Only the listener goes. Taking the history entry off here (history.back()) would fire a popstate that the NEXT controller of a development double-run reads as a press of Back and closes a modal that
      // opened with the page (from a link); when a modal closes by any means, the effect below has already taken its entry off.
      window.removeEventListener('popstate', onPop)
      ctl.current = null
    }
  }, [mark])
  useEffect(() => {
    ctl.current?.sync(open, true)
  }, [open])
}

/**
 * The keyboard goes back to where it was when a modal closes: Radix gives the focus back only to a Trigger, and the rows of the lists are not triggers, so the element that had the focus when the modal
 * opened (the row, or the card's title button) is remembered (before Radix moves the focus into the modal: a layout effect runs first) and focused again on close. Pass `onCloseAutoFocus` to the content.
 */
export function useRestoreFocus(open: boolean): { onCloseAutoFocus: (event: Event) => void } {
  const opener = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (
      open &&
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
    )
      opener.current = document.activeElement
  }, [open])
  return {
    onCloseAutoFocus: (event) => {
      event.preventDefault()
      const el = opener.current
      if (el && el.isConnected) el.focus({ preventScroll: true })
    }
  }
}
