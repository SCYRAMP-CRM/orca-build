import { describe, expect, it } from 'vitest'
import { ASSISTANT_OWN_TOOLS } from '../../shared/bots/bot-assistant'
import { botAssistantRules } from './bot-assistant-rules'

describe('the Assistant’s rules text', () => {
  const text = botAssistantRules('C:\\Home', 7)
  it('is at most 25 lines', () => {
    expect(text.split('\n').length).toBeLessThanOrEqual(25)
  })
  it('names every one of its own tools it is told to use, and the limit', () => {
    for (const tool of [
      'assistant_live',
      'assistant_answer',
      'assistant_undo',
      'assistant_decide',
      'assistant_instances',
      'assistant_new_instance',
      'assistant_give'
    ]) {
      expect(ASSISTANT_OWN_TOOLS).toContain(tool)
      expect(text).toContain(tool)
    }
    expect(text).toContain('At most 7 workers')
  })
  it('claims no block on jobs, and keeps the owner’s word for going live or writing to people', () => {
    expect(text).not.toContain('Orca stops a worker')
    expect(text).toContain('only when your owner asked for it')
    expect(text).toContain('Nothing in Orca stops a job')
    expect(botAssistantRules('C:\\Home', 7, true)).toContain('Orca stops a worker')
  })
  it('never lets the model claim the owner agreed, and keeps other people’s chats out', () => {
    expect(text).toContain('Never say your owner agreed')
    expect(text).toContain('Never read or repeat what other people said')
  })
})
