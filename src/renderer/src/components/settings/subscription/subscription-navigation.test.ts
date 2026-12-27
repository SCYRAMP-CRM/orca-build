import { describe, expect, it } from 'vitest'
import { buildSettingsNavigationMetadata } from '../navigation/useSettingsNavigationMetadata'
import { redirectMovedSettingsTarget } from '../navigation/settings-moved-targets'
import { isSettingsNavigationTarget } from '../navigation/settings-navigation-types'
import { matchesSettingsSearch } from '../search/settings-search'
import { getAccountsPaneSearchEntries } from '../accounts/accounts-search'
import { getSubscriptionPaneSearchEntries } from './subscription-search'

const sections = (isWebClient: boolean) =>
  buildSettingsNavigationMetadata({ isMac: false, isWindows: true, isWebClient, repos: [] })

describe('the Subscription entry in Settings', () => {
  it.each([false, true])(
    'sits right after AI Provider Accounts (web client: %s)',
    (isWebClient) => {
      const ids = sections(isWebClient).map((section) => section.id)
      expect(ids.indexOf('subscription')).toBe(ids.indexOf('accounts') + 1)
      expect(ids.indexOf('accounts')).toBeGreaterThan(-1)
    }
  )

  it('has its own title, in the capabilities group, with search entries for both tabs', () => {
    const section = sections(false).find((entry) => entry.id === 'subscription')
    expect(section?.title).toBe('Subscription')
    expect(section?.group).toBe('capabilities')
    expect(matchesSettingsSearch('claude accounts', section?.searchEntries ?? [])).toBe(true)
    expect(matchesSettingsSearch('subscription service', section?.searchEntries ?? [])).toBe(true)
  })

  it('moves Claude’s search entries from AI Provider Accounts to Subscription', () => {
    expect(matchesSettingsSearch('claude accounts', getAccountsPaneSearchEntries())).toBe(false)
    expect(matchesSettingsSearch('claude accounts', getSubscriptionPaneSearchEntries())).toBe(true)
    expect(matchesSettingsSearch('codex accounts', getAccountsPaneSearchEntries())).toBe(true)
    const accounts = sections(false).find((entry) => entry.id === 'accounts')
    expect(accounts?.description).not.toContain('Claude')
  })

  it('is a valid Settings link target', () => {
    expect(isSettingsNavigationTarget({ pane: 'subscription', repoId: null })).toBe(true)
  })
})

describe('links that opened the Claude accounts section', () => {
  it('land on the Subscription page, with their host and intent kept', () => {
    const hostScope = { kind: 'environment', environmentId: 'env-1' } as const
    expect(
      redirectMovedSettingsTarget({
        pane: 'accounts',
        repoId: null,
        sectionId: 'accounts-claude',
        hostScope,
        intent: 'native-accounts'
      })
    ).toEqual({
      pane: 'subscription',
      repoId: null,
      sectionId: 'accounts-claude',
      hostScope,
      intent: 'native-accounts'
    })
  })

  it('leave every other accounts link where it was', () => {
    for (const sectionId of ['accounts-codex', 'accounts-grok', 'accounts-gemini', undefined]) {
      const target = {
        pane: 'accounts',
        repoId: null,
        ...(sectionId ? { sectionId } : {})
      } as const
      expect(redirectMovedSettingsTarget(target)).toBe(target)
    }
    const other = { pane: 'general', repoId: null, sectionId: 'accounts-claude' } as const
    expect(redirectMovedSettingsTarget(other)).toBe(other)
  })
})
