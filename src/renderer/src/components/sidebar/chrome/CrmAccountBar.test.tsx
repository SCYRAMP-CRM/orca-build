// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'

const state = vi.hoisted(() => ({
  connector: null as null | { displayName: string; initials: string; photoUrl?: string },
  local: null as null | { displayName: string; initials: string },
  expected: false
}))

vi.mock('@/web/routes/crm-profile-store', () => ({ useCrmBrowserProfile: () => state.connector }))
vi.mock('@/web/direct-entry/local-entry-profile', () => ({
  OPEN_CRM_CONNECTION_EVENT: 'open-crm-connection',
  useLocalEntryProfile: () => state.local,
  localEntryExpected: () => state.expected,
  signOutOfLocalEntry: vi.fn()
}))
vi.mock('@/web/install/WebAppInstall', () => ({ InstallAppMenuItem: () => null }))

import { CrmAccountBar } from './CrmAccountRow'

function draw(): void {
  render(
    <TooltipProvider>
      <CrmAccountBar />
    </TooltipProvider>
  )
}

describe('the account button in the bottom bar', () => {
  afterEach(() => {
    cleanup()
    state.connector = null
    state.local = null
    state.expected = false
  })

  it('draws nothing before any sign-in', () => {
    draw()
    expect(document.querySelector('[data-crm-account-row]')).toBeNull()
  })

  it("shows only the initials; the name is in the screen-reader label and at the menu's top", async () => {
    state.local = { displayName: 'Amy Tester', initials: 'AT' }
    draw()
    const button = document.querySelector('[data-crm-account-row]') as HTMLElement
    expect(button.textContent).toBe('AT')
    expect(button.getAttribute('aria-label')).toBe('Signed in as Amy Tester')
    expect(button.querySelector('img')).toBeNull()
    await userEvent.click(button)
    expect(await screen.findByText('CRM connection')).toBeTruthy()
    expect(screen.getAllByText('Amy Tester').length).toBeGreaterThan(0)
    expect(screen.getByText('Sign out')).toBeTruthy()
  })

  it('keeps its place with a dot while the host has not answered', () => {
    state.expected = true
    draw()
    const button = document.querySelector('[data-crm-account-row]') as HTMLElement
    expect(button.textContent).toBe('·')
  })

  it("draws Dev's connector the same way, without a photo", () => {
    state.connector = {
      displayName: 'Amy Tester',
      initials: 'AT',
      photoUrl: '/orca-auth/photo/a.png'
    }
    draw()
    const link = document.querySelector('[data-crm-account-row]') as HTMLElement
    expect(link.tagName).toBe('A')
    expect(link.textContent).toBe('AT')
    expect(link.querySelector('img')).toBeNull()
    expect(link.getAttribute('aria-label')).toBe('Signed in as Amy Tester')
  })
})
