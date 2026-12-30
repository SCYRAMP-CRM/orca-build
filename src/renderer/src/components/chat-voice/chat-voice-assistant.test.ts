import { describe, expect, it } from 'vitest'
import { EMPTY_STRUCTURED_AGENT_SESSION } from '../../../../shared/agent-session/view/live-read/structured-agent-session-reducer'
import { assistantVoiceChat } from './chat-voice-directory'
import { chatVoiceSnapshot } from './chat-voice-snapshot'

const lead = {
  hostId: 'local',
  id: 'b1',
  name: 'Lead Bot',
  agent: 'claude',
  assistantChat: { sessionId: 's1' }
}
const keyOf = (sessionId: string): string => `pc:${sessionId}`

describe('the Assistant in a call', () => {
  it('is listed for the Lead Bot on Claude only', () => {
    expect(assistantVoiceChat(lead, keyOf)).toMatchObject({
      kind: 'assistant',
      key: 'pc:s1',
      label: 'Assistant'
    })
    expect(assistantVoiceChat({ ...lead, name: 'Ada Bot' }, keyOf)).toBeNull()
    expect(assistantVoiceChat({ ...lead, agent: 'codex' }, keyOf)).toBeNull()
    expect(assistantVoiceChat({ ...lead, assistantChat: null }, keyOf)).toBeNull()
  })

  it('marks the report of its own chat, and no other', () => {
    const entry = assistantVoiceChat(lead, keyOf)!
    const report = (key: string) =>
      chatVoiceSnapshot(
        EMPTY_STRUCTURED_AGENT_SESSION,
        undefined,
        { title: 'x', agent: 'claude' },
        { key, chats: [entry] }
      )
    expect(report('pc:s1')).toMatchObject({ assistant: true })
    expect(report('pc:other')).not.toHaveProperty('assistant')
  })
})
