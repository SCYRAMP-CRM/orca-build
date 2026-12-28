// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  ClaudeSubscriptionChatList,
  ClaudeSubscriptionStatus
} from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import { ClaudeSourceChoice } from './ClaudeSourceChoice'
import type { ClaudeSubscriptionOverviewState } from './use-claude-subscription-overview'

afterEach(cleanup)

const team = [
  { id: 'a', name: 'Team A', free: true, freeAt: null, fiveHourPercent: 40, weekPercent: 12 },
  { id: 'b', name: 'Team B', free: true, freeAt: null, fiveHourPercent: 5, weekPercent: 70 }
]

const ready = (
  statusPatch: Partial<ClaudeSubscriptionStatus> = {},
  list: Partial<ClaudeSubscriptionChatList> = {}
): ClaudeSubscriptionOverviewState => ({
  kind: 'ready',
  refreshing: false,
  overview: {
    status: {
      signedIn: true,
      source: 'crm',
      username: 'person@example.test',
      allowed: true,
      preferred: null,
      canChoose: null,
      subscriptions: team,
      chat: null,
      problem: null,
      ...statusPatch
    },
    list: { setup: 'ready', chats: [], ...list }
  }
})

const show = (
  state: ClaudeSubscriptionOverviewState,
  options: { signedOutOfLocal?: boolean; onChange?: (source: string) => Promise<void> } = {}
) => {
  const onChange = vi.fn(options.onChange ?? (async () => {}))
  render(
    <ClaudeSourceChoice
      state={state}
      signedOutOfLocal={options.signedOutOfLocal ?? false}
      onChange={onChange as never}
      onChoosePreferred={async () => 'saved'}
    />
  )
  return onChange
}
const choice = (name: 'Local' | 'CRM'): HTMLElement => screen.getByRole('radio', { name })
const inUse = (): string => screen.getByTestId('claude-source-in-use').textContent ?? ''

describe('Claude chats use: Local or CRM', () => {
  it('shows nothing until the host has answered', () => {
    show({ kind: 'loading' })
    expect(screen.queryByTestId('claude-source-choice')).toBeNull()
    cleanup()
    show({ kind: 'unavailable' })
    expect(screen.queryByTestId('claude-source-choice')).toBeNull()
  })

  it('has CRM chosen by default, one short line about what is in use, and no subscription picker', () => {
    show(ready())
    expect(screen.getByText('Claude chats use')).toBeTruthy()
    expect(choice('CRM').getAttribute('aria-checked')).toBe('true')
    expect(choice('Local').getAttribute('aria-checked')).toBe('false')
    expect(inUse()).toBe('In use now: the subscription the CRM gives each chat.')
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    expect(document.body.textContent).not.toContain('Team A')
  })

  it('switches to Local at once when a Claude login is signed in', async () => {
    const onChange = show(ready())
    await userEvent.click(choice('Local'))
    expect(onChange).toHaveBeenCalledWith('local')
    expect(screen.queryByTestId('claude-source-confirm')).toBeNull()
  })

  it('switches back to CRM', async () => {
    const onChange = show(ready({ source: 'local' }))
    expect(choice('Local').getAttribute('aria-checked')).toBe('true')
    expect(inUse()).toBe(
      'In use now: this computer’s own Claude login, the account chosen on the Local tab.'
    )
    await userEvent.click(choice('CRM'))
    expect(onChange).toHaveBeenCalledWith('crm')
  })

  it('says plainly beside the choice that no Claude login is signed in, and never switches to Local silently', async () => {
    const onChange = show(ready(), { signedOutOfLocal: true })
    expect(screen.getByTestId('claude-source-no-local').textContent).toBe(
      'No Claude login is signed in on this computer. Sign in on the Local tab before you choose Local.'
    )
    await userEvent.click(choice('Local'))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByTestId('claude-source-confirm').textContent).toContain(
      'Chats would not be able to answer until a Claude login is signed in. Use Local anyway?'
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.queryByTestId('claude-source-confirm')).toBeNull()
    await userEvent.click(choice('Local'))
    await userEvent.click(screen.getByRole('button', { name: 'Use Local' }))
    expect(onChange).toHaveBeenCalledWith('local')
  })

  it('on CRM, says chats use the own login for now and why, when the service cannot give one', () => {
    show(ready({ subscriptions: team.map((entry) => ({ ...entry, free: false })) }))
    expect(inUse()).toBe(
      'Chosen: CRM. For now chats use this computer’s own Claude login. Connected. No subscription is free now.'
    )
    cleanup()
    show(ready({ subscriptions: [] }))
    expect(inUse()).toContain('no subscription is in the pool yet')
    cleanup()
    show(ready({ allowed: false }))
    expect(inUse()).toContain('you have not been given access')
  })

  it('is disabled, with one plain line, where no CRM subscriptions can be reached', () => {
    show(
      ready(
        { signedIn: false, username: null, allowed: null, subscriptions: [] },
        { setup: 'not-set-up' }
      )
    )
    expect(choice('Local').hasAttribute('disabled')).toBe(true)
    expect(choice('CRM').hasAttribute('disabled')).toBe(true)
    expect(inUse()).toBe(
      'In use now: this computer’s own Claude login. Subscriptions from the CRM are not available here yet.'
    )
  })

  it('says that open chats change from their next reply', () => {
    show(
      ready(
        { source: 'local' },
        {
          chats: [
            {
              chatId: 'c1',
              name: 'One',
              subscription: null,
              appliesNextReply: true,
              reason: 'chose-local',
              nextFreeAt: null
            }
          ]
        }
      )
    )
    expect(inUse()).toContain('Chats that are open change from their next reply.')
  })

  it('says nothing was changed when the host refuses', async () => {
    show(ready(), {
      onChange: async () => {
        throw new Error('refused')
      }
    })
    await userEvent.click(choice('Local'))
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(
        'The change did not go through. Nothing was changed. Try again.'
      )
    )
  })
})
