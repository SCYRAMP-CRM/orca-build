import { describe, expect, it } from 'vitest'
import { safeField, safeLink, safeNote } from './accounts-page-safe-text'

describe('accounts page free text', () => {
  it('hides notes that hold or mention a secret', () => {
    for (const note of ['password: abc', 'api key = 123', 'the PIN is in the safe']) {
      expect(safeNote(note)).toEqual([null, true])
    }
    expect(safeNote('Billing address for the example team')).toEqual([
      'Billing address for the example team',
      false
    ])
  })

  it('hides links that carry a login or a key', () => {
    for (const link of [
      'https://user:pw@example.test/repo',
      'https://token@example.test/repo',
      'https://example.test/hook?access_token=abc',
      'postgres' + '://a:b@example.test/db'
    ]) {
      expect(safeLink(link)).toEqual([null, true])
    }
    expect(safeLink('https://example.test/team/repo')).toEqual([
      'https://example.test/team/repo',
      false
    ])
    expect(safeLink('git@example.test:team/repo.git')[1]).toBe(false)
  })

  it('drops a short field that looks like a key', () => {
    expect(safeField(`gh${'p_'}${'a1'.repeat(12)}`)).toBeNull()
    expect(safeField('Example team')).toBe('Example team')
  })
})
