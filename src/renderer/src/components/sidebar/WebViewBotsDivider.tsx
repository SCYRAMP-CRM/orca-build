import { useLayoutEffect, useRef } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import {
  SIDEBAR_BOTS_MIN_HEIGHT,
  SIDEBAR_PROJECTS_MIN_LIST_HEIGHT
} from '../../../../shared/sidebar-bots-height'

const key = 'orca.webView.botsFraction.v1'
function read(): number | null {
  try {
    const value = Number(localStorage.getItem(key))
    return value > 0 && value < 1 ? value : null
  } catch {
    return null
  }
}

/** Only the reserved strip takes touches. The two scroll views still own their entire row surfaces. */
export function WebViewBotsDivider({ first }: { first: boolean }): React.JSX.Element {
  const t = useTranslate()
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const handle = ref.current
    const bots = handle?.parentElement
    const parent = bots?.parentElement
    const projects = parent?.querySelector<HTMLElement>(':scope > [data-sidebar-projects-list]')
    if (!handle || !bots || !parent || !projects) {
      return
    }
    projects.dataset.webViewSlot = ''
    const direction = first ? 1 : -1
    let preferred = read()
    let drag: { id: number; y: number; height: number; moved: boolean } | undefined
    const header = bots.querySelector<HTMLElement>('[data-sidebar-section-header="bots"]')
    const minimumBots = () =>
      Math.max(
        SIDEBAR_BOTS_MIN_HEIGHT + handle.offsetHeight,
        (header?.offsetHeight ?? 0) + handle.offsetHeight + 56,
        Number.parseFloat(getComputedStyle(bots).minHeight) || 0
      )
    // In a short window the outer viewport scrolls. Leave a row of travel either way.
    const available = () =>
      bots.offsetHeight +
      projects.offsetHeight -
      Math.max(0, parent.scrollHeight - parent.clientHeight)
    const total = () =>
      Math.max(
        available(),
        minimumBots() + SIDEBAR_PROJECTS_MIN_LIST_HEIGHT + 2 * handle.offsetHeight
      )
    const render = (requested: number) => {
      const minimum = minimumBots()
      const budget = total()
      const maximum = budget - SIDEBAR_PROJECTS_MIN_LIST_HEIGHT
      const height = Math.round(Math.max(minimum, Math.min(maximum, requested)))
      bots.style.setProperty('--orca-bots-height', `${height}px`)
      projects.style.setProperty('--orca-projects-floor', `${Math.round(budget - height)}px`)
      handle.setAttribute('aria-valuemin', String(minimum))
      handle.setAttribute('aria-valuemax', String(maximum))
      handle.setAttribute('aria-valuenow', String(height))
    }
    const fit = () => {
      if (drag || !parent.clientHeight || !projects.clientHeight) {
        return
      }
      const initial =
        available() < total() ? minimumBots() + handle.offsetHeight : bots.offsetHeight
      render(preferred === null ? initial : preferred * total())
    }
    const commit = () => {
      if (!total()) {
        return
      }
      preferred = bots.offsetHeight / total()
      try {
        localStorage.setItem(key, String(preferred))
      } catch {
        /* Keep the session preference. */
      }
    }
    const finish = (save: boolean) => {
      const held = drag
      if (!held) {
        return
      }
      drag = undefined
      handle.removeAttribute('data-dragging')
      if (handle.hasPointerCapture(held.id)) {
        handle.releasePointerCapture(held.id)
      }
      if (save && held.moved && held.height !== bots.offsetHeight) {
        commit()
      } else {
        render(held.height)
      }
    }
    const cancel = () => finish(false)
    const down = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0 || drag) {
        return
      }
      event.preventDefault()
      handle.setPointerCapture(event.pointerId)
      drag = { id: event.pointerId, y: event.clientY, height: bots.offsetHeight, moved: false }
    }
    const move = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) {
        return
      }
      const delta = event.clientY - drag.y
      if (!drag.moved && Math.abs(delta) * (window.visualViewport?.scale || 1) < 4) {
        return
      }
      drag.moved = true
      handle.dataset.dragging = ''
      render(drag.height + direction * delta)
    }
    const up = (event: PointerEvent) => {
      if (event.pointerId !== drag?.id) {
        return
      }
      move(event)
      finish(true)
    }
    const extra = (event: PointerEvent) => {
      if (drag && event.pointerId !== drag.id) {
        cancel()
      }
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        cancel()
      }
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
        return
      }
      event.preventDefault()
      render(bots.offsetHeight + direction * (event.key === 'ArrowDown' ? 8 : -8))
      commit()
    }
    const resize = () => {
      cancel()
      fit()
    }
    const observer = new ResizeObserver(fit)
    observer.observe(parent)
    if (header) {
      observer.observe(header)
    }
    observer.observe(projects)
    fit()
    handle.addEventListener('pointerdown', down)
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
    handle.addEventListener('pointercancel', cancel)
    handle.addEventListener('lostpointercapture', cancel)
    handle.addEventListener('keydown', keydown)
    window.addEventListener('pointerdown', extra, true)
    window.addEventListener('blur', cancel)
    window.addEventListener('resize', resize)
    return () => {
      observer.disconnect()
      cancel()
      bots.style.removeProperty('--orca-bots-height')
      projects.style.removeProperty('--orca-projects-floor')
      delete projects.dataset.webViewSlot
      handle.removeEventListener('pointerdown', down)
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
      handle.removeEventListener('pointercancel', cancel)
      handle.removeEventListener('lostpointercapture', cancel)
      handle.removeEventListener('keydown', keydown)
      window.removeEventListener('pointerdown', extra, true)
      window.removeEventListener('blur', cancel)
      window.removeEventListener('resize', resize)
    }
  }, [first])
  return (
    <div
      ref={ref}
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label={t('sidebar.botsSplit.resize', 'Resize bots and projects')}
      data-sidebar-bots-resize-handle=""
      data-web-view-height={first ? 'below' : 'above'}
      className="absolute z-10 flex cursor-row-resize items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="pointer-events-none h-1 w-10 rounded-full bg-muted-foreground" />
    </div>
  )
}
