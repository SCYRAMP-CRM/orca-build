// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SUBSCRIPTION_OVERVIEW_REFRESH_MS,
  useClaudeSubscriptionOverview
} from './use-claude-subscription-overview'

const call = vi.hoisted(() => vi.fn())
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: call }))

const answer = (method: string): unknown =>
  method === 'claudeSubscription.chats'
    ? { setup: 'ready', chats: [] }
    : {
        signedIn: true,
        source: 'crm',
        username: 'person',
        allowed: true,
        preferred: null,
        canChoose: null,
        subscriptions: [],
        chat: null,
        problem: null
      }

const TARGET = { kind: 'local' } as const

beforeEach(() => {
  call.mockReset()
  call.mockImplementation(async (_target: unknown, method: string) => answer(method))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const reads = () => call.mock.calls.filter(([, method]) => method === 'claudeSubscription.status')

describe('reading the CRM tab', () => {
  it('reads the status and the chat list once when the tab opens, in the background', async () => {
    const { result } = renderHook(() => useClaudeSubscriptionOverview(TARGET))
    await waitFor(() => expect(result.current.state.kind).toBe('ready'))
    expect(reads()).toHaveLength(1)
    expect(call.mock.calls.map(([, method]) => method).sort()).toEqual([
      'claudeSubscription.chats',
      'claudeSubscription.status'
    ])
    expect(call.mock.calls.every(([, , , options]) => options?.background === true)).toBe(true)
    expect(reads()[0]?.[2]).toEqual({ choice: true })
  })

  it('sets where Claude chats get their login, then reads fresh; a refusal still reads again and rejects', async () => {
    const { result } = renderHook(() => useClaudeSubscriptionOverview(TARGET))
    await waitFor(() => expect(result.current.state.kind).toBe('ready'))
    await act(() => result.current.setSource('local'))
    const set = call.mock.calls.find(([, method]) => method === 'claudeSubscription.setSource')
    expect(set?.[2]).toEqual({ source: 'local' })
    expect(reads().at(-1)?.[2]).toEqual({ fresh: true, choice: true })
    const before = reads().length
    call.mockImplementationOnce(async () => {
      throw new Error('refused')
    })
    await act(async () => {
      await expect(result.current.setSource('crm')).rejects.toThrow('refused')
    })
    expect(reads().length).toBeGreaterThan(before)
  })

  it('saves the choice of subscription, answers with how it went, and reads fresh after', async () => {
    const { result } = renderHook(() => useClaudeSubscriptionOverview(TARGET))
    await waitFor(() => expect(result.current.state.kind).toBe('ready'))
    call.mockImplementation(async (_target: unknown, method: string) =>
      method === 'claudeSubscription.setPreferred'
        ? { result: 'saved', status: {} }
        : answer(method)
    )
    let outcome: unknown
    await act(async () => {
      outcome = await result.current.setPreferred('sub-1')
    })
    expect(outcome).toBe('saved')
    const set = call.mock.calls.find(([, method]) => method === 'claudeSubscription.setPreferred')
    expect(set?.[2]).toEqual({ subscriptionId: 'sub-1' })
    expect(reads().at(-1)?.[2]).toEqual({ fresh: true, choice: true })
    call.mockImplementationOnce(async () => {
      throw new Error('refused')
    })
    await act(async () => {
      await expect(result.current.setPreferred(null)).rejects.toThrow('refused')
    })
  })

  it('reads fresh on Refresh', async () => {
    const { result } = renderHook(() => useClaudeSubscriptionOverview(TARGET))
    await waitFor(() => expect(result.current.state.kind).toBe('ready'))
    act(() => result.current.refresh())
    await waitFor(() => expect(reads()).toHaveLength(2))
    expect(reads()[1]?.[2]).toEqual({ fresh: true, choice: true })
  })

  it('reads again once a minute while the page is in view, not more, and not while hidden', async () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useClaudeSubscriptionOverview(TARGET))
    const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
    await pass(10)
    expect(result.current.state.kind).toBe('ready')
    expect(reads()).toHaveLength(1)
    await pass(SUBSCRIPTION_OVERVIEW_REFRESH_MS - 100)
    expect(reads()).toHaveLength(1)
    await pass(200)
    expect(reads()).toHaveLength(2)
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    await pass(SUBSCRIPTION_OVERVIEW_REFRESH_MS * 3)
    expect(reads()).toHaveLength(2)
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  })

  it('stops reading when the tab closes', async () => {
    vi.useFakeTimers()
    const { unmount } = renderHook(() => useClaudeSubscriptionOverview(TARGET))
    await act(() => vi.advanceTimersByTimeAsync(10))
    unmount()
    await vi.advanceTimersByTimeAsync(SUBSCRIPTION_OVERVIEW_REFRESH_MS * 3)
    expect(reads()).toHaveLength(1)
  })

  it('says the host has nothing to read when the call fails, and keeps the last answer when a later read fails', async () => {
    call.mockRejectedValue(new Error('unknown method'))
    const first = renderHook(() => useClaudeSubscriptionOverview(TARGET))
    await waitFor(() => expect(first.result.current.state.kind).toBe('unavailable'))
    cleanup()
    call.mockImplementation(async (_target: unknown, method: string) => answer(method))
    const second = renderHook(() => useClaudeSubscriptionOverview(TARGET))
    await waitFor(() => expect(second.result.current.state.kind).toBe('ready'))
    call.mockRejectedValue(new Error('down'))
    act(() => second.result.current.refresh())
    await waitFor(() => expect(call.mock.calls.length).toBeGreaterThan(4))
    await waitFor(() =>
      expect(second.result.current.state).toMatchObject({ kind: 'ready', refreshing: false })
    )
  })
})
