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

describe('the Files page in the menu', () => {
  it('is listed next to the CRM entry only where the owner has switched it on', () => {
    expect(webSearchChoices(translate).some((choice) => choice.id === 'files')).toBe(false)
    const ids = webSearchChoices(translate, false, false, true).map((choice) => choice.id)
    expect(ids).toContain('files')
    expect(ids.indexOf('files')).toBe(ids.indexOf('crm') + 1)
    // a device that may only use Agents never sees it
    expect(webSearchChoices(translate, false, true, true).map((choice) => choice.id)).toEqual([
      'agents'
    ])
  })
})

describe('the Accounts page in the menu', () => {
  it('is listed only for the owner, and never on a device that may only use Agents', () => {
    expect(webSearchChoices(translate).some((choice) => choice.id === 'accounts')).toBe(false)
    const ids = webSearchChoices(translate, false, false, false, false, true).map(
      (choice) => choice.id
    )
    expect(ids).toContain('accounts')
    expect(
      webSearchChoices(translate, false, true, false, false, true).map((choice) => choice.id)
    ).toEqual(['agents'])
  })
})
