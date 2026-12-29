import { describe, expect, it } from 'vitest'
import { UNBRANDED_TEXT } from '../app-brand/app-brand'
import { createOrcaI18n } from './orca-i18n-instance'

describe('createOrcaI18n app name', () => {
  const orca = createOrcaI18n({
    loadCatalog: () => undefined,
    englishResources: {
      fromCatalog: 'Orca is ready, {{count}} of them for Orca Bot',
      plural_one: '{{count}} Orca window',
      plural_other: '{{count}} Orca windows'
    }
  })

  it('puts the app name into catalog texts and inline defaults', () => {
    expect(orca.translate('fromCatalog', 'x', { count: 2 })).toBe(
      'Bhole AI is ready, 2 of them for Orca Bot'
    )
    expect(orca.translate('notThere', 'Orca could not connect.')).toBe(
      'Bhole AI could not connect.'
    )
    expect(orca.translate('plural', 'x', { count: 3 })).toBe('3 Bhole AI windows')
  })

  it('can hand back the text without the name, for the places that show the full running name', () => {
    expect(orca.translate('notThere', 'Orca could not connect.', UNBRANDED_TEXT)).toBe('Orca could not connect.')
    expect(orca.translate('fromCatalog', 'x', { ...UNBRANDED_TEXT, count: 1 })).toBe(
      'Orca is ready, 1 of them for Orca Bot'
    )
  })

  it('keeps texts without the word as they are', () => {
    expect(orca.translate('other', 'Nothing to see.')).toBe('Nothing to see.')
  })
})
