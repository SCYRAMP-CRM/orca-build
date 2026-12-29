import { describe, expect, it } from 'vitest'
import {
  appNameForFlavor,
  brandText,
  classifyOrca,
  getRunningAppName,
  parseAppFlavor,
  readRunningAppFlavorFromPage,
  remainingOrca,
  runningNameText
} from './app-brand'

describe('brandText', () => {
  it('puts the app name where the app is meant', () => {
    expect(brandText('Orca could not connect.')).toBe('Bhole AI could not connect.')
    expect(brandText('Orca Dev and Orca Build')).toBe('Bhole AI Dev and Bhole AI Build')
    expect(brandText("Orca's server")).toBe("Bhole AI's server")
    expect(brandText('Remote Orca Servers')).toBe('Remote Bhole AI Servers')
    expect(brandText('Orca Mobile')).toBe('Bhole AI Mobile')
  })

  it('keeps the bots, the Company apps, the wake word and the original project services', () => {
    for (const text of [
      'Fall back to Orca Bot only',
      'Orca Company Dev',
      'Orca Dev Company',
      'Say Hey Orca to start',
      'Sign in to Orca Cloud',
      'Orca Relay is off',
      'Delete your Orca account',
      'Manage with the Orca CLI'
    ]) {
      expect(brandText(text)).toBe(text)
    }
  })

  it('keeps names in code, paths and addresses, and the lowercase command', () => {
    for (const text of [
      'Open %LOCALAPPDATA%\\Orca\\profile',
      'Orca/workspaces',
      'OrcaProfiles',
      'the orca command and orca-control',
      'Orca.exe',
      'ORCA_HOME',
      'user@Orca'
    ]) {
      expect(brandText(text)).toBe(text)
    }
  })

  it('renames prose compounds and keeps the @Orca mention', () => {
    expect(brandText('Orca-managed hooks and non-Orca worktrees')).toBe('Bhole AI-managed hooks and non-Bhole AI worktrees')
    expect(brandText('Mention @Orca in a chat')).toBe('Mention @Orca in a chat')
    expect(brandText('Orca-Preview-0.0.91.apk')).toBe('Orca-Preview-0.0.91.apk')
  })

  it('changes only the app word when it stands next to a kept name', () => {
    expect(brandText('Orca and Orca Bot')).toBe('Bhole AI and Orca Bot')
  })

  it('renames the name written in capitals, but not ticket keys', () => {
    expect(brandText('ORCA')).toBe('BHOLE AI')
    expect(brandText('One ORCA lead')).toBe('One BHOLE AI lead')
    expect(brandText('ORCA-20 needs approval')).toBe('ORCA-20 needs approval')
    expect(brandText('C0ORCA')).toBe('C0ORCA')
    expect(brandText('ORCA', 'Bhole AI Build')).toBe('BHOLE AI BUILD')
  })

  it('does nothing for a company clone (name Orca)', () => {
    expect(brandText('Orca could not connect.', 'Orca')).toBe('Orca could not connect.')
  })

  it('lists why each remaining Orca stays', () => {
    const left = remainingOrca(brandText('Orca and Orca Bot and Hey Orca'))
    expect(left.map((entry) => entry.reason)).toEqual([
      expect.stringContaining('bots'),
      expect.stringContaining('wake word')
    ])
    expect(classifyOrca('Orca')[0].keepReason).toBeUndefined()
  })
})

describe('which app is running', () => {
  it('knows dev, build and unknown', () => {
    expect(appNameForFlavor('dev')).toBe('Bhole AI Dev')
    expect(appNameForFlavor('build')).toBe('Bhole AI Build')
    expect(appNameForFlavor(null)).toBe('Bhole AI')
    expect(parseAppFlavor('Dev')).toBeNull()
    expect(parseAppFlavor('build')).toBe('build')
  })

  it('reads the flavor the server put in the page and falls back to the plain name', () => {
    const page = (content: string | null) => ({
      querySelector: () => (content === null ? null : { getAttribute: () => content })
    })
    expect(readRunningAppFlavorFromPage(page('build') as never)).toBe('build')
    expect(getRunningAppName()).toBe('Bhole AI Build')
    expect(runningNameText('Sign in to open Orca on this computer.')).toBe(
      'Sign in to open Bhole AI Build on this computer.'
    )
    expect(readRunningAppFlavorFromPage(page(null) as never)).toBeNull()
    expect(getRunningAppName()).toBe('Bhole AI')
    expect(readRunningAppFlavorFromPage(page('weird') as never)).toBeNull()
  })
})
