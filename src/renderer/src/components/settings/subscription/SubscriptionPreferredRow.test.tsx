// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ClaudeSubscriptionStatus } from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import { SubscriptionPreferredRow } from './SubscriptionPreferredRow'
import type { ClaudeSubscriptionOverview } from './use-claude-subscription-overview'

beforeAll(() => {
  // Radix's select asks the browser for pointer capture and scrolling that happy-dom lacks.
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.setPointerCapture ??= () => {}
  Element.prototype.releasePointerCapture ??= () => {}
  Element.prototype.scrollIntoView ??= () => {}
})
afterEach(cleanup)

const team = [
  { id: 'a', name: 'Team A', free: true, freeAt: null, fiveHourPercent: 40, weekPercent: 12 },
  { id: 'b', name: 'Team B', free: true, freeAt: null, fiveHourPercent: 5, weekPercent: 70 }
]

const overview = (
  status: Partial<ClaudeSubscriptionStatus> = {},
  chats: ClaudeSubscriptionOverview['list']['chats'] = []
): ClaudeSubscriptionOverview => ({
  status: {
    signedIn: true,
    source: 'crm',
    username: 'person@example.test',
    allowed: true,
    preferred: null,
    canChoose: true,
    subscriptions: team,
    chat: null,
    problem: null,
    ...status
  },
  list: { setup: 'ready', chats }
})

const show = (
  value: ClaudeSubscriptionOverview,
  onChoose: (id: string | null) => Promise<'saved' | 'not-administrator' | 'failed'> = async () =>
    'saved'
) => {
  const choose = vi.fn(onChoose)
  const view = render(<SubscriptionPreferredRow overview={value} onChoose={choose} />)
  return { choose, view }
}

const trigger = (): HTMLElement => screen.getByTestId('subscription-preferred-select')

describe('Subscription: which subscription the person’s chats use', () => {
  it('lists Automatic first, then every subscription with its 5-hour and week use', async () => {
    show(overview())
    expect(trigger().textContent).toContain('Automatic')
    await userEvent.click(trigger())
    const options = screen.getAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual([
      'AutomaticA free subscription for each chat',
      'Team A5h 40% · week 12%',
      'Team B5h 5% · week 70%'
    ])
  })

  it('says when a subscription is free again, or that it is off', async () => {
    show(
      overview({
        subscriptions: [
          {
            id: 'a',
            name: 'Team A',
            free: false,
            freeAt: Date.UTC(2030, 0, 1, 12),
            fiveHourPercent: 99,
            weekPercent: 60
          },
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
    await userEvent.click(trigger())
    const [, a, b] = screen.getAllByRole('option')
    expect(a?.textContent).toMatch(/^Team AFree /)
    expect(b?.textContent).toBe('Team BNot available')
  })

  it('shows the person’s present choice, and where chats are now', () => {
    show(
      overview({ preferred: 'b' }, [
        {
          chatId: 'c1',
          name: 'One',
          subscription: { id: 'a', name: 'Team A' },
          appliesNextReply: false,
          reason: null,
          nextFreeAt: null
        },
        {
          chatId: 'c2',
          name: 'Two',
          subscription: { id: 'a', name: 'Team A' },
          appliesNextReply: false,
          reason: null,
          nextFreeAt: null
        },
        {
          chatId: 'c3',
          name: 'Three',
          subscription: null,
          appliesNextReply: false,
          reason: 'none-free',
          nextFreeAt: null
        }
      ])
    )
    expect(trigger().textContent).toContain('Team B')
    expect(screen.getByTestId('subscription-preferred-in-use').textContent).toBe(
      'Your chats are on: Team A.'
    )
  })

  it('saves at once and says open chats change after their current reply', async () => {
    const { choose } = show(overview())
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('option', { name: /Team B/ }))
    expect(choose).toHaveBeenCalledWith('b')
    expect(await screen.findByTestId('subscription-preferred-saved')).toBeTruthy()
    expect(screen.getByTestId('subscription-preferred-saved').textContent).toBe(
      'Open chats change after their current reply.'
    )
  })

  it('sends null for Automatic', async () => {
    const { choose } = show(overview({ preferred: 'a' }))
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('option', { name: /Automatic/ }))
    expect(choose).toHaveBeenCalledWith(null)
  })

  it('says a failed save failed and puts the old choice back', async () => {
    const { choose } = show(overview({ preferred: 'a' }), async () => 'failed')
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('option', { name: /Team B/ }))
    expect(choose).toHaveBeenCalledWith('b')
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('The change did not go through. Your choice is back to Team A.')
    await waitFor(() => expect(trigger().textContent).toContain('Team A'))
    expect(screen.queryByTestId('subscription-preferred-saved')).toBeNull()
  })

  it('treats a request that throws like a failed save', async () => {
    show(overview(), async () => {
      throw new Error('timeout')
    })
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('option', { name: /Team B/ }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Your choice is back to Automatic.'
    )
  })

  it('says a full chosen subscription is used again when it is free', () => {
    show(
      overview({
        preferred: 'a',
        subscriptions: [
          {
            id: 'a',
            name: 'Team A',
            free: false,
            freeAt: Date.UTC(2030, 0, 1, 12),
            fiveHourPercent: 99,
            weekPercent: 60
          },
          team[1]!
        ]
      })
    )
    expect(screen.getByTestId('subscription-preferred-note').textContent).toMatch(
      /^Team A is full until .+, so chats use another subscription until it is free\.$/
    )
  })

  it('says an off chosen subscription is not available, and one outside the pool is gone', () => {
    show(
      overview({
        preferred: 'a',
        subscriptions: [
          {
            id: 'a',
            name: 'Team A',
            free: false,
            freeAt: null,
            fiveHourPercent: null,
            weekPercent: null
          }
        ]
      })
    )
    expect(screen.getByTestId('subscription-preferred-note').textContent).toBe(
      'Team A is not available now, so chats use another subscription until it is.'
    )
    cleanup()
    show(overview({ preferred: 'zzz' }))
    expect(screen.getByTestId('subscription-preferred-note').textContent).toBe(
      'Your chosen subscription is not in the pool now, so chats use another one.'
    )
  })

  it('shows only the choice, with who chooses, when the person may not choose', () => {
    show(overview({ canChoose: false, preferred: 'b' }))
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getByTestId('subscription-preferred-value').textContent).toBe('Team B')
    expect(screen.getByTestId('subscription-preferred-admin-only').textContent).toBe(
      'Your administrator chooses this in the CRM.'
    )
    cleanup()
    show(overview({ canChoose: false, preferred: null }))
    expect(screen.getByTestId('subscription-preferred-value').textContent).toBe('Automatic')
  })

  it('disables the list with one plain line while Local is chosen', () => {
    show(overview({ source: 'local', preferred: 'a' }))
    expect(
      trigger().hasAttribute('disabled') || trigger().getAttribute('data-disabled') !== null
    ).toBe(true)
    expect(screen.getByTestId('subscription-preferred-local').textContent).toBe(
      'Claude chats use this computer’s own login, so no subscription is chosen. Choose CRM above to pick one.'
    )
    expect(screen.queryByTestId('subscription-preferred-in-use')).toBeNull()
  })

  it('offers no way to turn on or off anyone’s access', async () => {
    show(overview())
    await userEvent.click(trigger())
    expect(within(screen.getByRole('listbox')).queryByText(/allow|access/i)).toBeNull()
  })
})
