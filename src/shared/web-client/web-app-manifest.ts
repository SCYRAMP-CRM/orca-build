import { APP_NAME } from '../app-brand/app-brand'
// Why: the web client can be installed on a phone and opens like an app. This is the one place that says what the installed app is:
// its name, where it starts and which addresses belong to it. Nothing here names a computer, a person or an address.

/** The grays of Orca's dark and light themes (the page background of each), for the bar and the opening screen. */
export const WEB_APP_THEME_COLOR_DARK = '#0a0a0a'
export const WEB_APP_THEME_COLOR_LIGHT = '#ffffff'

export type WebAppIconFiles = {
  /** File names next to the manifest (the same folder), never full addresses. */
  any192: string
  any512: string
  maskable512: string
}

/**
 * The manifest as the browser reads it. Every address is relative to the manifest's own place, which is `assets/` of the web
 * client, so it keeps working when a proxy serves the client under a prefix: `../` is where the page is served from, and the
 * page answers `/`, `/orca`, `/?page=...` and the CRM screens (`/sam-crm/...`) below it, so moving between them stays inside the app.
 */
export function buildWebAppManifest(icons: WebAppIconFiles): Record<string, unknown> {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    start_url: '../',
    scope: '../',
    display: 'standalone',
    theme_color: WEB_APP_THEME_COLOR_DARK,
    background_color: WEB_APP_THEME_COLOR_DARK,
    icons: [
      { src: `./${icons.any192}`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `./${icons.any512}`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `./${icons.maskable512}`, sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  }
}
