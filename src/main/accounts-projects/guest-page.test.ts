import { describe, expect, it } from 'vitest'
import { guestPage } from './guest-page'

describe('the page of a person who was given a setup', () => {
  const html = guestPage('abc')
  it('uses the same font as the rest, from this same server, and asks no outside file', () => {
    expect(html).toContain('font-family:"Space Grotesk"')
    expect(html).toContain('url(/assets/guest-space-grotesk-latin.woff2)')
    expect(html).not.toMatch(/https?:\/\//i)
  })
  it('keeps the server bundle clean: nothing above Latin-1 is written in the source text', () => {
    expect([...html].filter((c) => c.codePointAt(0)! > 0xff)).toEqual([])
  })
  it('says how long a gift lasts once, not twice', () => {
    expect(html).toContain("el('p', 'muted', 'Read only.')")
    expect(html).not.toContain("'Read only. ' + when(")
  })
})
