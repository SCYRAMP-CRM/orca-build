// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NativeChatComposerToolbar } from './NativeChatComposerToolbar'

// The test DOM lays nothing out: every control, More and Send is 40px wide, and each test gives the row its width.
let barWidth = 0
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => barWidth)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 40, 0))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function bar(width: number, withReadout: boolean) {
  barWidth = width
  const view = render(
    <NativeChatComposerToolbar
      left={[
        { id: 'attach', priority: 6, content: 'attach' },
        ...(withReadout
          ? [{ id: 'readout', priority: 5, liftsWhenTight: true, content: 'readout' }]
          : [])
      ]}
      right={[{ id: 'mic', priority: 2, content: 'mic' }]}
      primary="send"
    />
  )
  const control = (id: string) =>
    view.container.querySelector<HTMLElement>(`[data-composer-control="${id}"]`)!
  const root = view.container.firstElementChild
  if (!(root instanceof HTMLElement)) {
    throw new Error('The toolbar rendered nothing')
  }
  return { root, control }
}

it('keeps a readout in the row while every control fits', () => {
  const { root, control } = bar(400, true)
  expect(root.dataset.lifted).toBe('false')
  expect(control('readout').className).not.toContain('absolute')
})

it('gives the readout its own line before any control gives way', () => {
  const { root, control } = bar(130, true)
  expect(root.dataset.lifted).toBe('true')
  expect(control('readout').className).toContain('top-0')
  expect(control('readout').getAttribute('aria-hidden')).toBeNull()
  expect(control('mic').getAttribute('aria-hidden')).toBeNull()
})

it('still moves controls into More where the row cannot hold them alone', () => {
  const { control } = bar(90, true)
  expect(control('mic').getAttribute('aria-hidden')).toBe('true')
  expect(control('readout').getAttribute('aria-hidden')).toBeNull()
})

it('leaves a row with no readout as it was', () => {
  const { root, control } = bar(130, false)
  expect(root.dataset.lifted).toBe('false')
  expect(control('mic').getAttribute('aria-hidden')).toBeNull()
})
