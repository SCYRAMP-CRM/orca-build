// @vitest-environment happy-dom
import { useMemo } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import type { ClaudeChatLoginUse } from '../../../../../shared/claude-subscriptions/claude-chat-login-use'
import { CLAUDE_SUBSCRIPTION_SIGNED_OUT } from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import { NativeChatClaudeUseControl } from './NativeChatClaudeUseControl'
import { NativeChatClaudeSubscriptionContext } from './native-chat-claude-subscription'

afterEach(cleanup)

const refresh = vi.fn(async () => {})

function Host({ use }: { use: ClaudeChatLoginUse | undefined }): React.JSX.Element {
  const control = useMemo(
    () => ({ status: { ...CLAUDE_SUBSCRIPTION_SIGNED_OUT, chatUse: use }, refresh }),
    [use]
  )
  return (
    <NativeChatClaudeSubscriptionContext.Provider value={control}>
      <NativeChatClaudeUseControl />
    </NativeChatClaudeSubscriptionContext.Provider>
  )
}

const at = (percent: number) => ({ percent, resetsAt: Date.UTC(2031, 0, 2, 9, 30) })
const label = () => screen.getByTestId('claude-chat-use').textContent

it('labels the week’s use with the login, and follows the chat when it moves', () => {
  const view = render(<Host use={{ login: 'crm', week: at(41.6), fiveHour: at(7) }} />)
  expect(label()).toBe('42% (CRM)')
  view.rerender(<Host use={{ login: 'local', week: at(64), fiveHour: null }} />)
  expect(label()).toBe('64% (Local)')
  view.rerender(<Host use={{ login: 'crm', week: at(100), fiveHour: at(100) }} />)
  expect(label()).toBe('100% (CRM)')
})

it('shows a dash, never 0%, while the figure is not known', () => {
  const view = render(<Host use={{ login: 'crm', week: null, fiveHour: at(7) }} />)
  expect(label()).toBe('– (CRM)')
  view.rerender(<Host use={{ login: 'local', week: null, fiveHour: null }} />)
  expect(label()).toBe('– (Local)')
})

it('is absent for another agent or an older host', () => {
  render(<Host use={undefined} />)
  expect(screen.queryByTestId('claude-chat-use')).toBeNull()
})

it('opens on both windows with their resets, reading the status once and naming no subscription', async () => {
  refresh.mockClear()
  render(<Host use={{ login: 'crm', week: at(42), fiveHour: null }} />)
  await userEvent.click(screen.getByTestId('claude-chat-use'))
  const details = screen.getByTestId('claude-chat-use-details').textContent
  expect(details).toContain('Weekly42%Resets ')
  expect(details).toContain('5-hour–Reset time not known yet')
  expect(details).toContain('subscription from the CRM')
  expect(refresh).toHaveBeenCalledTimes(1)
})
