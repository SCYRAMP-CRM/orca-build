// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAppStore } from '@/store/index'
import { getDefaultSettings } from '../../../../../shared/orca-profiles/constants'
import { LOCAL_SETTINGS_HOST_SCOPE } from '../host-scope/settings-host-scope'
import { AccountsPane } from './AccountsPane'
import type { AccountsPaneScope } from './accounts-pane-types'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useAppStore.setState({ settingsSearchQuery: '', settingsNavigationTarget: null })
})

function stubApi(): void {
  const account = (id: string) => ({
    id,
    email: `${id}@example.test`,
    createdAt: 1,
    updatedAt: 1,
    lastAuthenticatedAt: 1
  })
  const known = {
    claudeAccounts: {
      list: async () => ({
        accounts: [
          { ...account('claude-one'), authMethod: 'subscription-oauth', managedAuthRuntime: 'host' }
        ],
        activeAccountId: null
      })
    },
    codexAccounts: {
      getPendingLoginUrl: async () => null,
      onPendingLoginUrlChanged: () => () => {},
      list: async () => ({
        accounts: [{ ...account('codex-one'), managedHomeRuntime: 'host' }],
        activeAccountId: null
      })
    },
    codexConfigSync: { status: async () => ({ state: 'idle' }) },
    runtime: {
      call: async () => ({
        ok: true,
        result: {
          accounts: [],
          activeAccountId: null,
          selectedAccountId: null,
          currentAccount: null,
          agyInstalled: false
        }
      }),
      subscribe: async () => ({ unsubscribe: () => {} })
    }
  }
  // The other providers' usage settings read their own parts of the API; here each answers with nothing.
  const quiet = new Proxy(
    {},
    { get: () => async () => ({ configured: false, accounts: [], connected: false }) }
  )
  vi.stubGlobal(
    'api',
    new Proxy(known, {
      get: (target, name) => (name in target ? target[name as keyof typeof target] : quiet)
    })
  )
}

const pane = (scope: AccountsPaneScope) => (
  <TooltipProvider>
    <AccountsPane
      settings={getDefaultSettings('/fixture')}
      updateSettings={() => {}}
      updateSettingsOrThrow={() => {}}
      hostScope={LOCAL_SETTINGS_HOST_SCOPE}
      scope={scope}
    />
  </TooltipProvider>
)

it('lists only Claude’s accounts for the Subscription page’s Local tab', async () => {
  stubApi()
  render(pane('claude'))
  expect(await screen.findByText('claude-one@example.test')).toBeTruthy()
  expect(document.getElementById('accounts-claude')).not.toBeNull()
  expect(screen.queryByText('codex-one@example.test')).toBeNull()
  expect(screen.queryByText(/Claude accounts are on the Subscription page/)).toBeNull()
})

it('lists every provider but Claude on AI Provider Accounts, with one line that leads to Claude’s list', async () => {
  stubApi()
  render(pane('others'))
  expect(await screen.findByText('codex-one@example.test')).toBeTruthy()
  expect(document.getElementById('accounts-claude')).toBeNull()
  expect(screen.queryByText('claude-one@example.test')).toBeNull()
  expect(screen.getByText(/Claude accounts are on the Subscription page, under Local/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Open Subscription' }))
  expect(useAppStore.getState().settingsNavigationTarget).toMatchObject({
    pane: 'subscription',
    sectionId: 'accounts-claude'
  })
})

it('keeps listing all of them when no scope is given', async () => {
  stubApi()
  render(pane('all'))
  expect(await screen.findByText('claude-one@example.test')).toBeTruthy()
  expect(await screen.findByText('codex-one@example.test')).toBeTruthy()
  expect(screen.queryByText(/Claude accounts are on the Subscription page/)).toBeNull()
})
