// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { syncThemeColor, themeColorFor } from './web-app-theme-color'

describe('theme color', () => {
  it('is Orca dark gray in the dark theme and white in the light theme', () => {
    expect(themeColorFor(true)).toBe('#0a0a0a')
    expect(themeColorFor(false)).toBe('#ffffff')
  })

  it('follows the page theme over the phone setting', () => {
    document.head.innerHTML =
      '<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#0a0a0a" media="(prefers-color-scheme: dark)">'
    document.documentElement.classList.add('dark')
    syncThemeColor(document)
    const metas = [...document.querySelectorAll('meta[name="theme-color"]')]
    expect(metas.map((meta) => meta.getAttribute('content'))).toEqual(['#0a0a0a', '#0a0a0a'])
    expect(metas.every((meta) => !meta.hasAttribute('media'))).toBe(true)
    document.documentElement.classList.remove('dark')
    syncThemeColor(document)
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      '#ffffff'
    )
  })
})
