// @vitest-environment happy-dom
import { useMemo } from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ClaudeSubscriptionStatus } from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import { useAppStore } from '../../../store/index'
import { NativeChatClaudeSubscriptionControl } from './NativeChatClaudeSubscriptionControl'
import { useClaudeSubscriptionNotice } from './claude-subscription-notice'
import { NativeChatClaudeSubscriptionContext } from './native-chat-claude-subscription'

afterEach(() => {
  cleanup()
  act(() =>
    useAppStore.setState({ rateLimits: { ...useAppStore.getState().rateLimits, claude: null } })
  )
})

const status = (patch: Partial<ClaudeSubscriptionStatus>): ClaudeSubscriptionStatus => ({
  signedIn: true,
  source: 'crm',
  username: 'person@example.test',
  allowed: true,
  preferred: null,
  canChoose: null,
  subscriptions: [
    { id: 'a', name: 'Team A', free: true, freeAt: null, fiveHourPercent: 1, weekPercent: 2 }
  ],
  chat: { subscription: null, appliesNextReply: false, reason: null, nextFreeAt: null },
  problem: null,
  ...patch
})

const onSubscription = (patch: Partial<ClaudeSubscriptionStatus> = {}) =>
  status({
    chat: {
      subscription: { id: 'a', name: 'Team A' },
      appliesNextReply: false,
      reason: null,
      nextFreeAt: null
    },
    ...patch
  })

const fallback = (
  reason: NonNullable<ClaudeSubscriptionStatus['chat']>['reason'],
  patch: Partial<ClaudeSubscriptionStatus> = {},
  nextFreeAt: number | null = null
) =>
  status({
    chat: { subscription: null, appliesNextReply: false, reason, nextFreeAt },
    ...patch
  })

function setLocalLogin(login: 'signed-in' | 'signed-out' | 'none'): void {
  const claude =
    login === 'none'
      ? null
      : {
          provider: 'claude',
          status: login === 'signed-out' ? 'error' : 'ok',
          session: null,
          weekly: null,
          updatedAt: 0,
          error: null,
          ...(login === 'signed-out'
            ? { usageMetadata: { failureKind: 'missing-credentials', attemptedSources: [] } }
            : {})
        }
  act(() =>
    useAppStore.setState({
      rateLimits: { ...useAppStore.getState().rateLimits, claude: claude as never }
    })
  )
}

function Host({ value }: { value: ClaudeSubscriptionStatus }): React.JSX.Element {
  const control = useMemo(() => ({ status: value, refresh: async () => {} }), [value])
  return (
    <NativeChatClaudeSubscriptionContext.Provider value={control}>
      <Slot />
    </NativeChatClaudeSubscriptionContext.Provider>
  )
}

/** What the composer does: a place in the bar only when there is a notice. */
function Slot(): React.JSX.Element {
  const notice = useClaudeSubscriptionNotice()
  return (
    <div data-testid="bar">
      <span data-testid="before">before</span>
      {notice ? <NativeChatClaudeSubscriptionControl /> : null}
      <span data-testid="after">after</span>
    </div>
  )
}

const shown = (): HTMLElement | null => screen.queryByTestId('claude-subscription-notice')

beforeEach(() => setLocalLogin('none'))

it('shows nothing, and takes no place in the bar, while the chat is on a subscription', () => {
  render(<Host value={onSubscription()} />)
  expect(shown()).toBeNull()
  expect(screen.getByTestId('bar').children).toHaveLength(2)
  // No subscription's name is anywhere in the chat.
  expect(document.body.textContent).not.toContain('Team A')
})

it('shows nothing for a chat on the own login that is signed in on this computer', () => {
  setLocalLogin('signed-in')
  render(<Host value={fallback('none-free')} />)
  expect(shown()).toBeNull()
  cleanup()
  render(<Host value={fallback('service-unavailable')} />)
  expect(shown()).toBeNull()
})

it('shows nothing for Local with a login, and for chats that never could use a subscription', () => {
  setLocalLogin('signed-in')
  render(<Host value={fallback('chose-local', { source: 'local' })} />)
  expect(shown()).toBeNull()
  cleanup()
  render(<Host value={fallback('not-yours')} />)
  expect(shown()).toBeNull()
  cleanup()
  render(<Host value={fallback('not-covered')} />)
  expect(shown()).toBeNull()
})

it('says why there is no login when no subscription is free, with the time when it is known', () => {
  setLocalLogin('signed-out')
  render(<Host value={fallback('none-free')} />)
  expect(shown()?.textContent).toBe('No subscription is free. Settings, Subscription')
  cleanup()
  render(<Host value={fallback('none-free', {}, Date.UTC(2030, 0, 1, 12, 0))} />)
  expect(shown()?.textContent).toMatch(
    /^No subscription is free until .+\. Settings, Subscription$/
  )
})

it('says why for not allowed, a service that did not answer, an old Claude Code and an empty pool', () => {
  const cases: [ClaudeSubscriptionStatus, string][] = [
    [
      fallback('not-allowed', { allowed: false }),
      'You have not been given access to subscriptions.'
    ],
    [fallback('service-unavailable'), 'The subscription service did not answer.'],
    [fallback('claude-too-old'), 'Claude Code is too old to use a subscription.'],
    [status({ subscriptions: [] }), 'No subscription is in the pool yet.'],
    [
      status({ signedIn: false, allowed: null, chat: null, subscriptions: [] }),
      'No subscription can be used here: this computer holds no CRM sign-in.'
    ]
  ]
  for (const [value, words] of cases) {
    render(<Host value={value} />)
    expect(shown()?.textContent).toBe(`${words} Settings, Subscription`)
    expect(document.body.textContent).not.toContain('Team A')
    cleanup()
  }
})

it('says there is no login on this computer when Local is chosen and none is signed in', () => {
  setLocalLogin('signed-out')
  render(<Host value={fallback('chose-local', { source: 'local' })} />)
  expect(shown()?.textContent).toBe(
    'No Claude login is signed in on this computer. Settings, Subscription'
  )
})

it('opens Settings, Subscription when pressed, and offers nothing to choose in the chat', async () => {
  const openSettingsTarget = vi.fn()
  const openSettingsPage = vi.fn()
  act(() => useAppStore.setState({ openSettingsTarget, openSettingsPage } as never))
  render(<Host value={fallback('none-free')} />)
  expect(screen.getAllByRole('button')).toHaveLength(1)
  await userEvent.click(screen.getByRole('button'))
  expect(openSettingsTarget).toHaveBeenCalledWith({ pane: 'subscription', repoId: null })
  expect(openSettingsPage).toHaveBeenCalled()
  expect(screen.queryByRole('menu')).toBeNull()
})
