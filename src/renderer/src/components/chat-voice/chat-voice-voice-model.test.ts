// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  chooseVoiceModel,
  forgetVoiceModel,
  sendWantedVoiceModel,
  takeVoiceModelMessage,
  useVoiceModelStore
} from './chat-voice-voice-model'

describe('the voice model choice', () => {
  beforeEach(() => {
    localStorage.clear()
    forgetVoiceModel()
  })

  it('shows what the service named last, with when it applies', () => {
    expect(
      takeVoiceModelMessage({ type: 'voice_model', model: 'sonnet', applies: 'next reply' })
    ).toBe(true)
    expect(useVoiceModelStore.getState()).toMatchObject({
      model: 'sonnet',
      known: true,
      applies: 'next reply'
    })
  })

  it('ignores a family it does not offer and messages of other kinds', () => {
    expect(takeVoiceModelMessage({ type: 'voice_model', model: 'fable' })).toBe(true)
    expect(useVoiceModelStore.getState().model).toBe('haiku')
    expect(takeVoiceModelMessage({ type: 'panel' })).toBe(false)
  })

  it('during a call it only asks: the shown name changes when the service answers', () => {
    const send = vi.fn()
    chooseVoiceModel('opus', send)
    expect(send).toHaveBeenCalledWith('voice_model', { model: 'opus' })
    expect(useVoiceModelStore.getState().model).toBe('haiku')
  })

  it('between calls it is kept and sent when the next call opens', () => {
    chooseVoiceModel('sonnet', null)
    expect(useVoiceModelStore.getState().model).toBe('sonnet')
    const send = vi.fn()
    sendWantedVoiceModel(send)
    expect(send).toHaveBeenCalledWith('voice_model', { model: 'sonnet' })
  })

  it('says nothing for the standard choice', () => {
    const send = vi.fn()
    sendWantedVoiceModel(send)
    expect(send).not.toHaveBeenCalled()
  })

  it('a failed switch brings the old name back', () => {
    takeVoiceModelMessage({ type: 'voice_model', model: 'haiku', applies: 'next reply' })
    chooseVoiceModel('opus', vi.fn())
    takeVoiceModelMessage({ type: 'voice_model', model: 'haiku', applies: 'next reply' })
    expect(useVoiceModelStore.getState().model).toBe('haiku')
  })
})
