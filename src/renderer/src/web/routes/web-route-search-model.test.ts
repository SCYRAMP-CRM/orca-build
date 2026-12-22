import { describe, expect, it } from 'vitest'
import { translate } from '@/i18n/i18n'
import { filterWebRouteChoices, webSearchChoices } from './web-route-search-model'
import { webDevDestinationUrl } from './web-route'

describe('Search pages entries', () => {
  it('lists User-wise devices only with a CRM sign-in in this browser', () => {
    expect(webSearchChoices(translate).some((choice) => choice.id === 'crm-devices')).toBe(false)
    const choices = webSearchChoices(translate, true)
    expect(choices.some((choice) => choice.id === 'crm-devices')).toBe(true)
    expect(filterWebRouteChoices(choices, 'devices')[0]).toMatchObject({
      id: 'crm-devices',
      action: 'devices'
    })
  })

  it('opens the CRM tab at its devices section', () => {
    expect(webDevDestinationUrl('/orca', 'crm-devices')).toContain('page=crm&section=devices')
  })
})
