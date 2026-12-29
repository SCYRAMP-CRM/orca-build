// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WebBuildButton } from './WebBuildButton'
import { brandText } from '../../../../shared/app-brand/app-brand'

const CURRENT = 'a'.repeat(40)
const LATEST = 'b'.repeat(40)

const reply = (body: unknown, code = 200): Response =>
  new Response(JSON.stringify(body), {
    status: code,
    headers: { 'Content-Type': 'application/json' }
  })

let requests: { url: string; method: string }[]
beforeEach(() => {
  requests = []
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function serve(answer: (query: URLSearchParams) => Response): void {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input), 'https://example.invalid')
    requests.push({ url: `${url.pathname}?${url.searchParams}`, method: init?.method ?? 'GET' })
    return answer(url.searchParams)
  })
}

it('stays out of sight signed out when the server refuses the update request', async () => {
  serve(() => new Response('Build updates unavailable', { status: 403 }))
  const { container } = render(<WebBuildButton quiet />)
  await waitFor(() => expect(requests.length).toBeGreaterThan(0))
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(container.textContent).toBe('')
  expect(screen.queryByRole('button')).toBeNull()
})

it('shows the button signed out once the server answers, with the same panel as in the app', async () => {
  serve(() => reply({ current: CURRENT, latest: LATEST, phase: 'idle' }))
  render(<WebBuildButton quiet />)
  const button = await screen.findByRole('button', { name: /build/i })
  fireEvent.click(button)
  expect(await screen.findByText('Update available')).toBeTruthy()
  expect(screen.getByText('Installed revision aaaaaaaa')).toBeTruthy()
  expect(
    screen.getByText(
      brandText(
        'Installing restarts the shared Orca server and may interrupt active agent sessions.'
      )
    )
  ).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Check for updates' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Install update' })).toBeTruthy()
  expect(requests.every((request) => request.method === 'POST')).toBe(true)
})

it('installs naming the revision that was shown, and reloads by itself when the new one answers', async () => {
  let phase: 'idle' | 'staging' = 'idle'
  let installed = false
  serve((query) => {
    if (query.get('action') === 'apply') {
      phase = 'staging'
    }
    if (phase === 'staging' && query.get('action') === 'status') {
      installed = true
    }
    return reply(
      installed
        ? { current: LATEST, latest: LATEST, phase: 'idle' }
        : { current: CURRENT, latest: LATEST, phase }
    )
  })
  const reload = vi.fn()
  vi.stubGlobal('location', { ...window.location, reload, port: '16787', hostname: 'localhost' })
  render(<WebBuildButton quiet />)
  fireEvent.click(await screen.findByRole('button', { name: /build/i }))
  fireEvent.click(await screen.findByRole('button', { name: 'Install update' }))
  await waitFor(() =>
    expect(requests.map((request) => request.url)).toContain(
      `/orca-update?action=apply&commit=${LATEST}`
    )
  )
  await waitFor(() => expect(reload).toHaveBeenCalled(), { timeout: 5000 })
  vi.unstubAllGlobals()
})

it('is the same button signed in (not quiet): it shows even when the first request fails', async () => {
  serve(() => new Response('no', { status: 502 }))
  render(<WebBuildButton />)
  fireEvent.click(await screen.findByRole('button', { name: /build/i }))
  expect(await screen.findByText('Could not reach the update service. Try again.')).toBeTruthy()
})
