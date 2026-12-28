// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { samCrmGoalsAddress, samCrmRequestedPath } from './sam-crm-route'

describe('the CRM Goals address', () => {
  it('is Goals for the path, a bare view and a page under it', () => {
    expect(samCrmGoalsAddress('?page=crm&path=%2Fgoals')).toBe(true)
    expect(samCrmGoalsAddress('?page=crm&view=goals')).toBe(true)
    expect(samCrmGoalsAddress('?page=crm&path=%2Fgoals%2Freports%3Fa%3D1')).toBe(true)
  })
  it('is not Goals for another page, another route or no page', () => {
    expect(samCrmGoalsAddress('?page=crm&path=%2Fgoals-2')).toBe(false)
    expect(samCrmGoalsAddress('?page=crm&path=%2Fprojects')).toBe(false)
    expect(samCrmGoalsAddress('?page=crm')).toBe(false)
    expect(samCrmGoalsAddress('?page=agents&path=%2Fgoals')).toBe(false)
    expect(samCrmGoalsAddress('')).toBe(false)
  })
  it('falls back to the start page for an address that is not a CRM page', () => {
    expect(samCrmRequestedPath('?page=crm&path=%2F%2Fevil.example')).toBe('/dashboard')
    expect(samCrmRequestedPath('?page=crm&path=%2Fapi%2Fx')).toBe('/dashboard')
  })
})
