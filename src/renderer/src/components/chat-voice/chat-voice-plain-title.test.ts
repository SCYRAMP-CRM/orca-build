import { describe, expect, it } from 'vitest'
import { plainChatName, UNNAMED_CHAT } from './chat-voice-plain-title'

describe('what a chat that is not an agent’s is called', () => {
  it('uses the workspace name the sidebar shows', () => {
    expect(plainChatName({ workspaceName: ' Fix the login ', floorName: 'Shop' })).toBe(
      'Fix the login'
    )
  })

  it('uses the Floor’s name when the workspace has none', () => {
    expect(plainChatName({ workspaceName: '  ', floorName: 'Shop' })).toBe('Shop')
    expect(plainChatName({ workspaceName: null, floorName: 'Shop' })).toBe('Shop')
  })

  it('says "This chat" when there is neither, never a message', () => {
    expect(plainChatName({})).toBe(UNNAMED_CHAT)
    expect(UNNAMED_CHAT).toBe('This chat')
  })
})
