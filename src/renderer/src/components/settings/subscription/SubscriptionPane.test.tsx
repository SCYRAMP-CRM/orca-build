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
const hook = vi.hoisted(() => ({
  state: { kind: 'loading' } as unknown,
  setSource: vi.fn(async () => {})
}))
vi.mock('./use-claude-subscription-overview', () => ({
  useClaudeSubscriptionOverview: () => ({
    state: hook.state,
    refresh: () => {},
    setSource: hook.setSource
  })
}))

afterEach(() => {
  hook.state = { kind: 'loading' }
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
  it('has two tabs, Local and CRM, and opens on Local with the Claude list', () => {
    render(pane())
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Local', 'CRM'])
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('accounts-pane').textContent).toBe('claude')
    expect(screen.queryByTestId('service-tab')).toBeNull()
  })

  it('switches to the CRM tab and back', async () => {
    render(pane())
    await userEvent.click(screen.getByRole('tab', { name: 'CRM' }))
    expect(screen.getByTestId('service-tab')).toBeTruthy()
    expect(screen.queryByTestId('accounts-pane')).toBeNull()
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Local' }))
    await userEvent.click(screen.getByRole('tab', { name: 'Local' }))
    expect(screen.getByTestId('accounts-pane')).toBeTruthy()
  })

  it('opens the CRM tab for a search only that tab answers', () => {
    render(pane())
    act(() => useAppStore.setState({ settingsSearchQuery: 'usage limit' }))
    expect(screen.getByTestId('service-tab')).toBeTruthy()
  })

  it('puts the Local or CRM choice above the two tabs, and warns when no Claude login is signed in', async () => {
    hook.state = {
      kind: 'ready',
      refreshing: false,
      overview: {
        status: {
          signedIn: true,
          source: 'crm',
          username: 'person',
          allowed: true,
          preferred: null,
          canChoose: null,
          subscriptions: [],
          chat: null,
          problem: null
        },
        list: { setup: 'ready', chats: [] }
      }
    }
    act(() =>
      useAppStore.setState({
        rateLimits: {
          ...useAppStore.getState().rateLimits,
          claude: {
            provider: 'claude',
            status: 'error',
            session: null,
            weekly: null,
            updatedAt: 0,
            error: null,
            usageMetadata: { failureKind: 'missing-credentials', attemptedSources: [] }
          } as never
        }
      })
    )
    render(pane())
    const choice = screen.getByTestId('claude-source-choice')
    const firstTab = screen.getAllByRole('tab')[0] as HTMLElement
    expect(choice.compareDocumentPosition(firstTab) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByTestId('claude-source-no-local')).toBeTruthy()
    await userEvent.click(screen.getByRole('radio', { name: 'Local' }))
    expect(hook.setSource).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Use Local' }))
    expect(hook.setSource).toHaveBeenCalledWith('local')
    act(() =>
      useAppStore.setState({ rateLimits: { ...useAppStore.getState().rateLimits, claude: null } })
    )
  })

  it('stays on Local for a search about Claude’s accounts', () => {
    render(pane())
    act(() => useAppStore.setState({ settingsSearchQuery: 'claude accounts' }))
    expect(screen.getByTestId('accounts-pane')).toBeTruthy()
  })
})
