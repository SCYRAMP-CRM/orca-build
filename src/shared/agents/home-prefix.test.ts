import { describe, expect, it } from 'vitest'
import { homeDisplayName, homeNumberTitle, normalizeHomePrefix } from './home-prefix'

describe('Home names', () => {
  it('reads "Home N (name)" with the number fixed, or the fallback with no name', () => {
    expect(homeDisplayName({ ordinal: 2, prefix: 'xcbxczbxc' }, 'Home Chat')).toBe(
      'Home 2 (xcbxczbxc)'
    )
    expect(homeDisplayName({ ordinal: 2, prefix: '' }, 'Home Chat')).toBe('Home Chat')
    expect(homeDisplayName(undefined, 'Home Chat')).toBe('Home Chat')
    expect(homeNumberTitle({ ordinal: 3, prefix: '' }, 'x')).toBe('Home 3')
    expect(homeNumberTitle({ ordinal: 3, prefix: 'b' }, 'x')).toBe('Home 3 (b)')
  })

  it('clears on blank and refuses multi-line or over-long names', () => {
    expect(normalizeHomePrefix('   ')).toBe('')
    expect(normalizeHomePrefix('a\nb')).toBeNull()
    expect(normalizeHomePrefix('x'.repeat(121))).toBeNull()
    expect(normalizeHomePrefix('  Café  ')).toBe('Café')
  })
})
