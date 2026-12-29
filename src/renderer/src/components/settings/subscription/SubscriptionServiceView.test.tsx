// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import type {
  ClaudeSubscriptionChatList,
  ClaudeSubscriptionStatus
} from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import { SubscriptionServiceView, subscriptionServiceState } from './SubscriptionServiceView'
import type { ClaudeSubscriptionOverviewState } from './use-claude-subscription-overview'

vi.mock('@/web/routes/sam-crm-route', () => ({
  samCrmEnabled: () => crmOn,
  samCrmUrl: (pathname: string, path: string) =>
    `${pathname}?page=crm&path=${encodeURIComponent(path)}`
}))
let crmOn = true

beforeEach(() => {
  crmOn = true
})
afterEach(cleanup)

const status = (patch: Partial<ClaudeSubscriptionStatus> = {}): ClaudeSubscriptionStatus => ({
  signedIn: true,
  source: 'crm',
  username: 'person@example.test',
  allowed: true,
  preferred: null,
  canChoose: null,
  subscriptions: [
    { id: 'a', name: 'Team A', free: true, freeAt: null, fiveHourPercent: 40, weekPercent: 12 },
    { id: 'b', name: 'Team B', free: true, freeAt: null, fiveHourPercent: 5, weekPercent: 70 }
  ],
  chat: null,
  problem: null,
  ...patch
})

const ready = (
  statusPatch: Partial<ClaudeSubscriptionStatus> = {},
  list: Partial<ClaudeSubscriptionChatList> = {}
): ClaudeSubscriptionOverviewState => ({
  kind: 'ready',
  refreshing: false,
  overview: { status: status(statusPatch), list: { setup: 'ready', chats: [], ...list } }
})

const show = (state: ClaudeSubscriptionOverviewState, onRefresh = vi.fn()) => {
  render(<SubscriptionServiceView state={state} onRefresh={onRefresh} />)
  return onRefresh
}
const stateOf = (): string | null =>
  screen.getByTestId('subscription-service').getAttribute('data-state')

describe('CRM tab: each state', () => {
  it('says in one sentence that the service is not set up on this host', () => {
    show(
      ready(
        { signedIn: false, username: null, allowed: null, subscriptions: [] },
        { setup: 'not-set-up' }
      )
    )
    expect(stateOf()).toBe('not-set-up')
    expect(screen.getByText(/not set up on this computer/i)).toBeTruthy()
    expect(screen.queryByText('Signed in as')).toBeNull()
    expect(screen.queryByTestId('subscription-row')).toBeNull()
  })

  it('says not connected when no CRM sign-in is held', () => {
    show(
      ready(
        { signedIn: false, username: null, allowed: null, subscriptions: [] },
        { setup: 'not-signed-in' }
      )
    )
    expect(stateOf()).toBe('not-signed-in')
    expect(screen.getByText(/Not connected: this computer holds no CRM sign-in/)).toBeTruthy()
  })

  it('says why after a restart', () => {
    show(
      ready(
        { signedIn: false, username: null, allowed: null, subscriptions: [] },
        { setup: 'after-restart' }
      )
    )
    expect(screen.getByText(/Bhole AI was restarted here/)).toBeTruthy()
  })

  it('says the service did not answer, and shows no stale subscriptions', () => {
    show(
      ready({
        problem: 'The subscription service did not answer. Chats use your own Claude login.'
      })
    )
    expect(stateOf()).toBe('service-down')
    expect(screen.getByText(/the subscription service did not answer/i)).toBeTruthy()
    expect(screen.queryByTestId('subscription-row')).toBeNull()
  })

  it('says the person is not allowed, and lists no subscription', () => {
    show(ready({ allowed: false, subscriptions: [] }))
    expect(stateOf()).toBe('not-allowed')
    expect(screen.getByText(/you have not been given access/i)).toBeTruthy()
    expect(screen.getByText('Not allowed')).toBeTruthy()
    expect(screen.queryByTestId('subscription-row')).toBeNull()
  })

  it('says nothing is free and when one is free again', () => {
    const freeAt = new Date(2026, 11, 28, 14, 0).getTime()
    show(
      ready({
        subscriptions: [
          { id: 'a', name: 'Team A', free: false, freeAt, fiveHourPercent: 100, weekPercent: 30 },
          {
            id: 'b',
            name: 'Team B',
            free: false,
            freeAt: null,
            fiveHourPercent: null,
            weekPercent: null
          }
        ]
      })
    )
    expect(stateOf()).toBe('nothing-free')
    expect(screen.getByText(/No subscription is free now/)).toBeTruthy()
    const rows = screen.getAllByTestId('subscription-row')
    expect(within(rows[0]!).getByText(/^Free /)).toBeTruthy()
    expect(within(rows[1]!).getByText('Not available')).toBeTruthy()
  })

  it('shows who is signed in, that they are allowed, and each subscription’s 5-hour and week use', () => {
    show(ready())
    expect(stateOf()).toBe('ready')
    expect(screen.getByText('Connected.')).toBeTruthy()
    expect(screen.getByText('person@example.test')).toBeTruthy()
    expect(screen.getByText('Allowed')).toBeTruthy()
    const rows = screen.getAllByTestId('subscription-row')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]!).getByText('5h 40% · week 12%')).toBeTruthy()
    expect(within(rows[1]!).getByText('5h 5% · week 70%')).toBeTruthy()
  })

  it('says no subscription is in the pool, and how to put one there, when the service lists none for an allowed person', () => {
    show(ready({ subscriptions: [] }))
    expect(stateOf()).toBe('none-in-pool')
    // The Connection line must not simply say all is well.
    expect(screen.queryByText('Connected.')).toBeNull()
    expect(
      screen.getByText('Connected and allowed, but no subscription is in the pool yet.')
    ).toBeTruthy()
    expect(
      screen.getByText(
        /^No subscription is in the pool yet\. Adding one in the CRM is not enough: switch on "In the pool" for it on the CRM Subscriptions page\.$/
      )
    ).toBeTruthy()
    // It does not claim that any are stored, and the old wording is gone.
    expect(document.body.textContent).not.toContain('No subscriptions yet')
    // The CRM button sits in the same group as that text, and only once.
    const group = screen.getByText(/^No subscription is in the pool yet\./)
      .parentElement as HTMLElement
    expect(within(group).getByRole('link', { name: /Open CRM Subscriptions/ })).toBeTruthy()
    expect(screen.getAllByRole('link', { name: /Open CRM Subscriptions/ })).toHaveLength(1)
  })

  it('keeps the pool sentence without a button where the CRM screens are off', () => {
    crmOn = false
    show(ready({ subscriptions: [] }))
    expect(screen.getByText(/^No subscription is in the pool yet\./)).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Open CRM Subscriptions/ })).toBeNull()
  })

  it('shows each chat on its subscription, or on this computer’s own login with the reason', () => {
    const freeAt = new Date(2026, 11, 28, 9, 30).getTime()
    show(
      ready(
        {},
        {
          chats: [
            {
              chatId: 'c1',
              name: 'Fix the build',
              subscription: { id: 'a', name: 'Team A' },
              appliesNextReply: true,
              reason: null,
              nextFreeAt: null
            },
            {
              chatId: 'c2',
              name: null,
              subscription: null,
              appliesNextReply: false,
              reason: 'none-free',
              nextFreeAt: freeAt
            },
            {
              chatId: 'c3',
              name: 'Old one',
              subscription: null,
              appliesNextReply: false,
              reason: 'claude-too-old',
              nextFreeAt: null
            }
          ]
        }
      )
    )
    const rows = screen.getAllByTestId('subscription-chat-row')
    expect(rows).toHaveLength(3)
    expect(within(rows[0]!).getByText('Fix the build')).toBeTruthy()
    expect(within(rows[0]!).getByText(/On Team A/)).toBeTruthy()
    expect(within(rows[0]!).getByText(/Changes with the next reply/)).toBeTruthy()
    expect(within(rows[1]!).getByText('Claude chat')).toBeTruthy()
    expect(within(rows[1]!).getByText(/own login\. No subscription was free\. Free /)).toBeTruthy()
    expect(within(rows[2]!).getByText(/Claude Code is too old/)).toBeTruthy()
  })

  it('says when no chat has started, and when the host has no service to read', () => {
    show(ready())
    expect(screen.getByText(/No Claude chat has started/)).toBeTruthy()
    cleanup()
    show({ kind: 'unavailable' })
    expect(screen.getByText(/has no subscription service to read/)).toBeTruthy()
    cleanup()
    show({ kind: 'loading' })
    expect(screen.getByText('Reading the service.')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Refresh/ }).hasAttribute('disabled')).toBe(true)
  })

  it('names no state for a host that reports sign-in without a list', () => {
    expect(
      subscriptionServiceState({
        status: status({ signedIn: false }),
        list: { setup: 'ready', chats: [] }
      })
    ).toBe('not-signed-in')
  })
})

describe('CRM tab: buttons', () => {
  it('Refresh asks for a fresh read', () => {
    const onRefresh = show(ready())
    fireEvent.click(screen.getByRole('button', { name: /Refresh/ }))
    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('opens the CRM Subscriptions page inside Bhole AI, and only where the CRM screens are on', () => {
    show(ready())
    const link = screen.getByRole('link', { name: /Open CRM Subscriptions/ })
    expect(link.getAttribute('href')).toContain(encodeURIComponent('/subscriptions'))
    cleanup()
    crmOn = false
    show(ready())
    expect(screen.queryByRole('link', { name: /Open CRM Subscriptions/ })).toBeNull()
  })

  it('shows no token, pass or cookie, whatever it was given', () => {
    show(ready())
    const text = document.body.textContent ?? ''
    expect(text).not.toMatch(/sk-ant|crm_token|Bearer|MADEUP/)
  })
})

describe('Links to the Claude accounts section', () => {
  it('open the Subscription page through the store', () => {
    useAppStore.getState().openSettingsTarget({
      pane: 'accounts',
      repoId: null,
      sectionId: 'accounts-claude'
    })
    expect(useAppStore.getState().settingsNavigationTarget).toMatchObject({
      pane: 'subscription',
      sectionId: 'accounts-claude'
    })
    useAppStore.getState().openSettingsTarget({ pane: 'accounts', repoId: null })
    expect(useAppStore.getState().settingsNavigationTarget?.pane).toBe('accounts')
    useAppStore.getState().clearSettingsTarget()
  })
})
