import {
  WEB_APP_THEME_COLOR_DARK,
  WEB_APP_THEME_COLOR_LIGHT
} from '../../../../shared/web-client/web-app-manifest'

// Why: web-index.html names a light and a dark bar color by the phone's own setting, but Orca's theme can differ from it.
// Once the page has chosen its theme, the browser's bar (and the installed app's status bar) follows the page.

export function themeColorFor(dark: boolean): string {
  return dark ? WEB_APP_THEME_COLOR_DARK : WEB_APP_THEME_COLOR_LIGHT
}

export function syncThemeColor(doc: Document = document): void {
  const color = themeColorFor(doc.documentElement.classList.contains('dark'))
  for (const meta of doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.removeAttribute('media')
    meta.setAttribute('content', color)
  }
}

/** Follows the page's dark/light class from now on; returns the stop function. */
export function installThemeColorSync(doc: Document = document): () => void {
  syncThemeColor(doc)
  const observer = new MutationObserver(() => syncThemeColor(doc))
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}
