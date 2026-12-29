import { describe, expect, it } from 'vitest'
import { checkAgentLaunchModelPreferences } from '../../../agent-launch/choices/agent-launch-model-preferences'
import { orderEffortLevels } from '../view/effort-level-order'
import { sayNativeChatSessionOptionEnglish } from '../../../native-chat/input/session-options/native-chat-session-option-labels'
import { resolveAgentSessionOptionLaunch } from '../launch/agent-session-option-launch'

// Codex 0.179.0 offers "persistent" (keep working on long-running tasks) for gpt-6.3-astra only.
describe('Codex effort "persistent"', () => {
  it('is accepted for gpt-6.3-astra and applied as the reasoning effort', () => {
    expect(
      checkAgentLaunchModelPreferences({
        agent: 'codex',
        model: 'gpt-6.3-astra',
        effort: 'persistent'
      })
    ).toEqual({ preferences: { model: 'gpt-6.3-astra', effort: 'persistent' } })
    const resolved = resolveAgentSessionOptionLaunch(
      'codex',
      { model: 'gpt-6.3-astra', effort: 'persistent' },
      [],
      false
    )
    expect(resolved.appliedValues).toEqual({ model: 'gpt-6.3-astra', effort: 'persistent' })
  })

  it('keeps the levels gpt-6.3-astra already had', () => {
    for (const effort of ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']) {
      expect(
        checkAgentLaunchModelPreferences({ agent: 'codex', model: 'gpt-6.3-astra', effort })
      ).toEqual({ preferences: { model: 'gpt-6.3-astra', effort } })
    }
  })

  it('is still refused for every other model, listed or not', () => {
    for (const model of ['gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna', 'gpt-5.5', 'gpt-9-new']) {
      const result = checkAgentLaunchModelPreferences({
        agent: 'codex',
        model,
        effort: 'persistent'
      })
      expect('refusal' in result && result.refusal.code).toBe('invalid_argument')
    }
  })

  it('sorts after ultra and has a plain label', () => {
    expect(
      orderEffortLevels([{ value: 'persistent' }, { value: 'ultra' }, { value: 'low' }]).map(
        (choice) => choice.value
      )
    ).toEqual(['low', 'ultra', 'persistent'])
    expect(sayNativeChatSessionOptionEnglish('persistent')).toBe('Persistent')
  })
})
