// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defaultLayout } from './layout-model'
import { useLayoutStore } from './layout-store'
import { LayoutButton } from './LayoutButton'

beforeEach(() => {
  localStorage.clear()
  useLayoutStore.setState({ ...defaultLayout() })
})
afterEach(cleanup)

describe('Layout button', () => {
  it('opens a choice and sets the screen count', () => {
    render(<LayoutButton />)
    fireEvent.click(screen.getByRole('button', { name: 'Layout' }))
    fireEvent.click(document.querySelector('[data-layout-count="3"]')!)
    expect(useLayoutStore.getState().count).toBe(3)
  })
})
