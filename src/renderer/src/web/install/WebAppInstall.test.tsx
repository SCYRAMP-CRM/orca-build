// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { InstallAppLine, InstallAppMenuItem } from './WebAppInstall'
import type { BeforeInstallPromptEvent } from './web-app-install'

const phone = vi.hoisted(() => ({ value: true, webClient: true }))
// "phone.value" is the main pointer being a finger, at any width: the phone layout is not consulted.
vi.mock('@/lib/phone-layout/phone-layout', () => ({ useTouchKeyDevice: () => phone.value }))
vi.mock('@/app-shell/platform/web-client-location', () => ({
  isWebClientLocation: () => phone.webClient
}))

const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36'
const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1'
const FIREFOX_ANDROID = 'Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0'

function setup(
  userAgent: string,
  options: { secure?: boolean; prompt?: boolean; standalone?: boolean } = {}
) {
  Object.defineProperty(window.navigator, 'userAgent', { value: userAgent, configurable: true })
  Object.defineProperty(window.navigator, 'platform', { value: 'Linux', configurable: true })
  Object.defineProperty(window, 'isSecureContext', {
    value: options.secure ?? true,
    configurable: true
  })
  window.matchMedia = ((query: string) => ({
    matches: options.standalone === true && query === '(display-mode: standalone)',
    addEventListener() {},
    removeEventListener() {}
  })) as unknown as typeof window.matchMedia
  let event: BeforeInstallPromptEvent | null = null
  if (options.prompt) {
    event = new Event('beforeinstallprompt') as BeforeInstallPromptEvent
    event.prompt = vi.fn(async () => {})
    event.userChoice = Promise.resolve({ outcome: 'accepted' as const })
  }
  ;(window as { __orcaInstall?: unknown }).__orcaInstall = { event, installed: false }
  return event
}

beforeEach(() => {
  phone.value = true
  phone.webClient = true
})
afterEach(() => cleanup())

describe('InstallAppLine (sign-in page)', () => {
  it('Android Chrome: a button that opens the browser install question', async () => {
    const event = setup(CHROME_ANDROID, { prompt: true })
    render(<InstallAppLine />)
    fireEvent.click(screen.getByRole('button', { name: 'Install app' }))
    expect(event?.prompt).toHaveBeenCalledTimes(1)
  })

  it('iPhone: a button that shows Share, Add to Home Screen', () => {
    setup(SAFARI_IPHONE)
    render(<InstallAppLine />)
    expect(screen.queryByText(/Add to Home Screen/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Install app' }))
    expect(screen.getByText('Tap Share, then Add to Home Screen.')).toBeTruthy()
  })

  it('plain http: one sentence and no button', () => {
    setup(CHROME_ANDROID, { secure: false })
    render(<InstallAppLine />)
    expect(screen.getByText(/plain http/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('a browser with no install: one sentence and no button', () => {
    setup(FIREFOX_ANDROID)
    render(<InstallAppLine />)
    expect(screen.getByText(/cannot install Bhole AI as an app/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('Chrome that has not offered the install yet: one sentence and no dead button', () => {
    setup(CHROME_ANDROID)
    render(<InstallAppLine />)
    expect(screen.getByText(/not offering to install Bhole AI right now/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('installed app: nothing', () => {
    setup(CHROME_ANDROID, { prompt: true, standalone: true })
    const { container } = render(<InstallAppLine />)
    expect(container.textContent).toBe('')
  })

  it('computer with a mouse: nothing, whatever the browser says', () => {
    phone.value = false
    setup(CHROME_ANDROID, { prompt: true })
    const { container } = render(<InstallAppLine />)
    expect(container.textContent).toBe('')
  })

  it('desktop shell (not the web client): nothing, even with a finger and an offer', () => {
    phone.webClient = false
    setup(CHROME_ANDROID, { prompt: true })
    const { container } = render(<InstallAppLine />)
    expect(container.textContent).toBe('')
  })

  it("Bhole AI's own Android app: nothing", () => {
    setup(CHROME_ANDROID, { prompt: true })
    ;(window as { __orcaWebViewInjected?: boolean }).__orcaWebViewInjected = true
    const { container } = render(<InstallAppLine />)
    delete (window as { __orcaWebViewInjected?: boolean }).__orcaWebViewInjected
    expect(container.textContent).toBe('')
  })
})

function openMenu(): void {
  render(
    <DropdownMenu defaultOpen>
      <DropdownMenuTrigger>menu</DropdownMenuTrigger>
      <DropdownMenuContent>
        <InstallAppMenuItem />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

describe('InstallAppMenuItem (account menu)', () => {
  it('Android Chrome: Install app opens the browser question', () => {
    const event = setup(CHROME_ANDROID, { prompt: true })
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Install app' }))
    expect(event?.prompt).toHaveBeenCalledTimes(1)
  })

  it('iPhone: Install app shows the steps and keeps the menu open', () => {
    setup(SAFARI_IPHONE)
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Install app' }))
    expect(screen.getByText('Tap Share, then Add to Home Screen.')).toBeTruthy()
  })

  it('no install possible: a sentence, no item', () => {
    setup(CHROME_ANDROID, { secure: false })
    openMenu()
    expect(screen.queryByRole('menuitem')).toBeNull()
    expect(screen.getByText(/plain http/)).toBeTruthy()
  })

  it('installed app and computer with a mouse: nothing in the menu', () => {
    setup(CHROME_ANDROID, { prompt: true, standalone: true })
    openMenu()
    expect(screen.queryByText('Install app')).toBeNull()
    cleanup()
    phone.value = false
    setup(CHROME_ANDROID, { prompt: true })
    openMenu()
    expect(screen.queryByText('Install app')).toBeNull()
  })
})
