// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_SETTINGS_HOST_SCOPE } from '../host-scope/settings-host-scope'
import { act } from '@testing-library/react'
import { useAppStore } from '@/store/index'
import { SubscriptionPane } from './SubscriptionPane'

vi.mock('../accounts/AccountsPane', () => ({
  AccountsPane: ({ scope }: { scope?: string }) => <div data-testid="accounts-pane">{scope}</div>
}))
vi.mock('./SubscriptionServiceTab', () => ({
  SubscriptionServiceTab: () => <div data-testid="service-tab" />
}))

afterEach(() => {
  cleanup()
  useAppStore.setState({ settingsSearchQuery: '' })
})

const pane = () => (
  <SubscriptionPane
    settings={{} as never}
    updateSettings={() => {}}
    updateSettingsOrThrow={() => {}}
    hostScope={LOCAL_SETTINGS_HOST_SCOPE}
  />
)

describe('Subscription page tabs', () => {
  it('has two tabs, Local and Subscription service, and opens on Local with the Claude list', () => {
    render(pane())
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Local', 'Subscription service'])
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('accounts-pane').textContent).toBe('claude')
    expect(screen.queryByTestId('service-tab')).toBeNull()
  })

  it('switches to the service tab and back', async () => {
    render(pane())
    await userEvent.click(screen.getByRole('tab', { name: 'Subscription service' }))
    expect(screen.getByTestId('service-tab')).toBeTruthy()
    expect(screen.queryByTestId('accounts-pane')).toBeNull()
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Local' }))
    await userEvent.click(screen.getByRole('tab', { name: 'Local' }))
    expect(screen.getByTestId('accounts-pane')).toBeTruthy()
  })

  it('opens the service tab for a search only that tab answers', () => {
    render(pane())
    act(() => useAppStore.setState({ settingsSearchQuery: 'usage limit' }))
    expect(screen.getByTestId('service-tab')).toBeTruthy()
  })

  it('stays on Local for a search about Claude’s accounts', () => {
    render(pane())
    act(() => useAppStore.setState({ settingsSearchQuery: 'claude accounts' }))
    expect(screen.getByTestId('accounts-pane')).toBeTruthy()
  })
})
