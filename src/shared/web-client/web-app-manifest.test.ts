import { describe, expect, it } from 'vitest'
import {
  WEB_APP_THEME_COLOR_DARK,
  WEB_APP_THEME_COLOR_LIGHT,
  buildWebAppManifest
} from './web-app-manifest'
import { APP_NAME } from '../app-brand/app-brand'

const manifest = buildWebAppManifest({
  any192: 'a-192.png',
  any512: 'a-512.png',
  maskable512: 'a-mask.png'
}) as {
  name: string
  short_name: string
  start_url: string
  scope: string
  display: string
  theme_color: string
  background_color: string
  icons: { src: string; sizes: string; type: string; purpose: string }[]
}

describe('web app manifest', () => {
  it('is an installable standalone app with the app name from the one brand file', () => {
    expect(manifest.name).toBe(APP_NAME)
    expect(manifest.short_name).toBe(APP_NAME)
    expect(manifest.display).toBe('standalone')
  })

  it('starts and scopes at the folder above assets/, so /, /orca, /?page= and /sam-crm stay inside the app', () => {
    // The manifest lives in assets/, so ../ is where the page is served from, also under a proxy prefix.
    expect(manifest.start_url).toBe('../')
    expect(manifest.scope).toBe('../')
    const manifestAddress = 'https://host.invalid/assets/orca-app-manifest-1.webmanifest'
    const scope = new URL(manifest.scope, manifestAddress)
    for (const path of ['/', '/orca', '/?page=crm', '/sam-crm/subscriptions', '/orca-connect']) {
      expect(new URL(path, manifestAddress).pathname.startsWith(scope.pathname)).toBe(true)
    }
    expect(new URL(manifest.start_url, manifestAddress).pathname).toBe('/')
  })

  it('has a 192 and a 512 icon, and a maskable one', () => {
    expect(manifest.icons.map((icon) => [icon.sizes, icon.purpose])).toEqual([
      ['192x192', 'any'],
      ['512x512', 'any'],
      ['512x512', 'maskable']
    ])
    expect(manifest.icons.every((icon) => icon.type === 'image/png')).toBe(true)
    expect(manifest.icons.every((icon) => icon.src.startsWith('./'))).toBe(true)
  })

  it('uses the grays of the themes', () => {
    expect(manifest.theme_color).toBe(WEB_APP_THEME_COLOR_DARK)
    expect(manifest.background_color).toBe(WEB_APP_THEME_COLOR_DARK)
    expect(WEB_APP_THEME_COLOR_LIGHT).toBe('#ffffff')
  })

  it('names no computer, person, address or token', () => {
    const text = JSON.stringify(manifest)
    expect(text).not.toMatch(/https?:|:\/\/|@|token|cookie|tailnet|\.ts\.net/i)
  })
})
