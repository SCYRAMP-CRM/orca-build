// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DatabasesTab } from './DatabasesTab'

const database = (key: 'crm' | 'other', label: string) => ({
  key,
  label,
  ref: '',
  host: 'saved on this computer',
  port: 5432,
  schema: null,
  checks: 'The port answers.'
})

function serve(link: string | null): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            databases: [database('other', 'Records database'), database('crm', 'Made-up reports')],
            second: { saved: true, name: 'Made-up reports', port: 5432, link },
            last: { crm: null, other: null }
          }),
          { status: 200 }
        )
    )
  )
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('the second database on the Databases tab', () => {
  it('shows a saved web address as a link that opens in a new tab with noopener', async () => {
    serve('https://example.test/reports')
    render(<DatabasesTab />)
    const link = await screen.findByRole('link', { name: /example\.test\/reports/ })
    expect(link.getAttribute('href')).toBe('https://example.test/reports')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it.each(['javascript:alert(1)', 'data:text/html,x', 'ftp://example.test/x', 'not an address'])(
    'never makes %s a link',
    async (link) => {
      serve(link)
      render(<DatabasesTab />)
      await screen.findByText('Made-up reports')
      expect(screen.queryByRole('link')).toBeNull()
    }
  )

  it('says where a database is without a dangling project word', async () => {
    serve(null)
    render(<DatabasesTab />)
    await screen.findByText('Made-up reports')
    expect(document.body.textContent).toContain('saved on this computer, port 5432')
    expect(document.body.textContent).not.toMatch(/project\s*$/m)
  })
})
