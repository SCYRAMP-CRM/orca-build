import { useEffect } from 'react'

/** Consume the header space only while a finger scrolls a transcript. The composer stays bottom-aligned. */
export function useWebViewTopEdge(): void {
  useEffect(() => {
    const root = document.documentElement
    let reading: HTMLElement | null = null
    let timer = 0
    let offset = 0
    let last = 0
    function restore() {
      window.clearTimeout(timer)
      root.style.removeProperty('--orca-scroll-under')
      reading = null
      offset = 0
    }
    function start(event: TouchEvent) {
      restore()
      if (
        !root.hasAttribute('data-orca-edge') ||
        event.touches.length !== 1 ||
        !(event.target instanceof Element) ||
        event.target.closest('pre,button,a,input,textarea,video,iframe')
      ) {
        return
      }
      reading = event.target.closest<HTMLElement>('[data-native-chat-scroll]')
      last = reading?.scrollTop ?? 0
    }
    function scroll(event: Event) {
      if (
        !reading ||
        event.target !== reading ||
        !reading.isConnected ||
        !window.getSelection()?.isCollapsed ||
        root.dataset.phonePanel
      ) {
        return
      }
      if (!offset && Math.abs(reading.scrollTop - last) > 4) {
        const top = reading.getBoundingClientRect().top
        // A lower split or an embedded transcript must not pull other panes out of view.
        if (
          top <= 0 ||
          top > Math.min(180 / (window.visualViewport?.scale || 1), window.innerHeight / 3)
        ) {
          return
        }
        offset = Math.ceil(top)
        root.style.setProperty('--orca-scroll-under', `${-offset}px`)
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(restore, 160)
    }
    function end() {
      if (!offset) {
        restore()
      }
    }
    document.addEventListener('touchstart', start, { capture: true, passive: true })
    document.addEventListener('scroll', scroll, true)
    document.addEventListener('touchend', end, true)
    document.addEventListener('touchcancel', restore, true)
    window.addEventListener('resize', restore)
    window.addEventListener('blur', restore)
    return () => {
      restore()
      document.removeEventListener('touchstart', start, true)
      document.removeEventListener('scroll', scroll, true)
      document.removeEventListener('touchend', end, true)
      document.removeEventListener('touchcancel', restore, true)
      window.removeEventListener('resize', restore)
      window.removeEventListener('blur', restore)
    }
  }, [])
}
