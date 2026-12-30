// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Service from './chat-voice-service'

const request = vi.fn<typeof fetch>()
let page = 0

/** The service asks once per page, so each test loads its own copy of it (React stays shared). */
async function mount(): Promise<{ current: boolean | null }> {
  const own = `./chat-voice-service.ts?page=${++page}`
  const service: typeof Service = await import(/* @vite-ignore */ own)
  const { result } = renderHook(() => service.useChatVoiceServed())
  await pass(0)
  return result
}

const pass = (ms: number): Promise<unknown> => act(() => vi.advanceTimersByTimeAsync(ms))
const says = (voice: boolean): Response => Response.json({ voice })

beforeEach(() => {
  vi.useFakeTimers()
  request.mockReset()
  vi.stubGlobal('fetch', request)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('whether voice is served', () => {
  it.each([
    ['a failed request', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a restarting server', () => Promise.resolve(new Response('', { status: 503 }))]
  ])('asks again after %s instead of keeping the old Call', async (_name, noAnswer) => {
    request.mockImplementationOnce(noAnswer).mockImplementation(async () => says(true))
    const served = await mount()
    expect(served.current).toBe(null)
    await pass(2_000)
    expect(served.current).toBe(true)
  })

  it('waits longer between tries, up to half a minute', async () => {
    request.mockRejectedValue(new TypeError('Failed to fetch'))
    await mount()
    await pass(2_000 + 4_000 + 8_000 + 16_000)
    expect(request).toHaveBeenCalledTimes(5)
    await pass(30_000)
    expect(request).toHaveBeenCalledTimes(6)
  })

  it.each([
    ['the server says no', () => says(false)],
    ['the server has no such route', () => new Response('', { status: 404 })],
    ['a page comes back instead of an answer', () => new Response('<!doctype html>')]
  ])('keeps the old Call when %s', async (_name, answer) => {
    request.mockImplementation(async () => answer())
    const served = await mount()
    expect(served.current).toBe(false)
    await pass(60_000)
    expect(request).toHaveBeenCalledTimes(1)
  })
})
