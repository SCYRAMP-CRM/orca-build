// @vitest-environment happy-dom
import { useMemo } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import type { ClaudeSubscriptionStatus } from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import { NativeChatClaudeSubscriptionControl } from './NativeChatClaudeSubscriptionControl'
import { NativeChatClaudeSubscriptionContext } from './native-chat-claude-subscription'

afterEach(cleanup)

const POOL_WORDS =
  'No subscription is in the pool yet. Adding one in the CRM is not enough: switch on "In the pool" for it on the CRM Subscriptions page.'

const status = (patch: Partial<ClaudeSubscriptionStatus>): ClaudeSubscriptionStatus => ({
  signedIn: true,
  source: 'crm',
  username: 'person@example.test',
  allowed: true,
  subscriptions: [],
  chat: { subscription: null, appliesNextReply: false, reason: null, nextFreeAt: null },
  problem: null,
  ...patch
})

function Host({ value }: { value: ClaudeSubscriptionStatus }): React.JSX.Element {
  const control = useMemo(() => ({ status: value, refresh: async () => {} }), [value])
  return (
    <NativeChatClaudeSubscriptionContext.Provider value={control}>
      <NativeChatClaudeSubscriptionControl />
    </NativeChatClaudeSubscriptionContext.Provider>
  )
}

const label = (): HTMLElement => screen.getByTestId('claude-subscription-label')

const team = [
  { id: 'a', name: 'Team A', free: true, freeAt: null, fiveHourPercent: 1, weekPercent: 2 },
  { id: 'b', name: 'Team B', free: true, freeAt: null, fiveHourPercent: 3, weekPercent: 4 }
]

it('shows only the subscription’s name, and nothing to click or choose', async () => {
  render(
    <Host
      value={status({
        subscriptions: team,
        chat: {
          subscription: { id: 'a', name: 'Team A' },
          appliesNextReply: false,
          reason: null,
          nextFreeAt: null
        }
      })}
    />
  )
  expect(label().textContent).toBe('Team A')
  expect(screen.queryByRole('button')).toBeNull()
  await userEvent.click(label())
  // No menu opens, and the other subscription is never offered.
  expect(screen.queryByText('Team B')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.body.textContent).not.toMatch(/applies from the next reply|Choose/)
})

it('says Own login, with the reason as its tooltip, for a chat on this computer’s login', () => {
  render(
    <Host
      value={status({
        subscriptions: team,
        chat: { subscription: null, appliesNextReply: false, reason: 'not-yours', nextFreeAt: null }
      })}
    />
  )
  expect(label().textContent).toBe('Own login')
  expect(label().getAttribute('title')).toBe(
    'This chat was started for someone else, so it uses this computer’s Claude login.'
  )
  expect(screen.queryByRole('button')).toBeNull()
})

it('says a chat set to Local is on the own login because of that choice', () => {
  render(
    <Host
      value={status({
        source: 'local',
        chat: {
          subscription: null,
          appliesNextReply: true,
          reason: 'chose-local',
          nextFreeAt: null
        }
      })}
    />
  )
  expect(label().textContent).toBe('Own login')
  expect(label().getAttribute('title')).toBe(
    'Claude chats use this computer’s own login. You can change that in Settings, Subscription. The change applies from the next reply.'
  )
})

it('says no subscription is in the pool, and how to put one there, for an allowed person with an empty list', () => {
  render(<Host value={status({})} />)
  expect(label().textContent).toBe('Own login')
  expect(label().getAttribute('title')).toBe(POOL_WORDS)
  expect(document.body.textContent).not.toContain('No subscriptions yet')
})

it('does not say that when the person is not allowed or subscriptions are listed', () => {
  render(<Host value={status({ allowed: false })} />)
  expect(label().getAttribute('title') ?? '').not.toContain('in the pool yet')
  cleanup()
  render(<Host value={status({ subscriptions: team })} />)
  expect(label().getAttribute('title') ?? '').not.toContain('in the pool yet')
})

it('says Own login without a CRM sign-in', () => {
  render(<Host value={status({ signedIn: false, allowed: null, chat: null, problem: null })} />)
  expect(label().textContent).toBe('Own login')
  expect(label().getAttribute('title')).toContain('CRM sign-in')
})
