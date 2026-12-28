import { describe, expect, it } from 'vitest'
import {
  createTalk,
  ECHO_MS,
  HOLD_MS,
  MAX_OPEN_MS,
  TAIL_MS,
  type TalkDeps
} from './chat-voice-talk'

// A clock the test moves by hand, so every wait of the press is exact.
function rig() {
  let now = 1000
  let timers: { at: number; run: () => void; id: number }[] = []
  let next = 1
  const log: string[] = []
  const shown: { listening: boolean; note: string | null }[] = []
  const deps: TalkDeps = {
    mic: (open) => log.push(open ? 'mic:open' : 'mic:closed'),
    tone: (kind) => log.push(`tone:${kind}`),
    tell: (message) => log.push(`tell:${message}`),
    changed: (state) => shown.push(state),
    now: () => now,
    later: (run, ms) => {
      const id = next++
      timers.push({ at: now + ms, run, id })
      return id
    },
    clear: (timer) => {
      timers = timers.filter((entry) => entry.id !== timer)
    }
  }
  const advance = (ms: number) => {
    const until = now + ms
    for (;;) {
      timers.sort((a, b) => a.at - b.at)
      const due = timers.find((entry) => entry.at <= until)
      if (!due) {
        break
      }
      timers = timers.filter((entry) => entry !== due)
      now = due.at
      due.run()
    }
    now = until
  }
  return { talk: createTalk(deps), log, shown, advance, pending: () => timers.length }
}

describe('button mode: the press', () => {
  it('a tap opens the microphone, the next tap sends, after a short tail so the last word is not cut', () => {
    const { talk, log, advance } = rig()
    talk.down()
    advance(80)
    talk.up()
    expect(talk.listening).toBe(true)
    expect(log).toEqual(['mic:open', 'tone:start', 'tell:ptt_start'])
    advance(2000)
    talk.down()
    talk.up()
    expect(talk.listening).toBe(false)
    // Not yet: the owner's last syllable is still leaving the microphone.
    expect(log).not.toContain('tell:ptt_end')
    advance(TAIL_MS - 1)
    expect(log).not.toContain('mic:closed')
    advance(1)
    expect(log.slice(3)).toEqual(['mic:closed', 'tone:stop', 'tell:ptt_end'])
  })

  it('holding and letting go sends the same way', () => {
    const { talk, log, advance } = rig()
    talk.down()
    advance(HOLD_MS + 100)
    expect(talk.listening).toBe(true)
    talk.up()
    expect(talk.listening).toBe(false)
    advance(TAIL_MS)
    expect(log).toEqual([
      'mic:open',
      'tone:start',
      'tell:ptt_start',
      'mic:closed',
      'tone:stop',
      'tell:ptt_end'
    ])
  })

  it('a key tap toggles the same way', () => {
    const { talk, log, advance } = rig()
    talk.tap()
    expect(talk.listening).toBe(true)
    talk.tap()
    advance(TAIL_MS)
    expect(log.filter((entry) => entry.startsWith('tell:'))).toEqual([
      'tell:ptt_start',
      'tell:ptt_end'
    ])
  })

  it('cancel closes at once and sends nothing: no end, no late timer', () => {
    const { talk, log, advance, pending } = rig()
    talk.tap()
    advance(1500)
    talk.cancel()
    expect(talk.listening).toBe(false)
    expect(log.slice(3)).toEqual(['mic:closed', 'tone:stop', 'tell:ptt_cancel'])
    expect(pending()).toBe(0)
    advance(MAX_OPEN_MS + TAIL_MS)
    expect(log).not.toContain('tell:ptt_end')
  })

  it('cancel in the tail still drops the words', () => {
    const { talk, log, advance } = rig()
    talk.tap()
    talk.tap()
    advance(TAIL_MS / 2)
    talk.cancel('hidden')
    advance(1000)
    expect(log.filter((entry) => entry.startsWith('tell:'))).toEqual([
      'tell:ptt_start',
      'tell:ptt_cancel'
    ])
    expect(log.at(-1)).toBe('tell:ptt_cancel')
  })

  it('cancel with nothing open does nothing', () => {
    const { talk, log } = rig()
    talk.cancel('moved')
    expect(log).toEqual([])
  })

  it('a touch lost during a hold drops what was said; the microphone ends closed', () => {
    const { talk, log, shown, advance } = rig()
    talk.down()
    advance(HOLD_MS + 50)
    talk.lostPointer()
    expect(talk.listening).toBe(false)
    expect(log).toContain('tell:ptt_cancel')
    expect(log).not.toContain('tell:ptt_end')
    expect(shown.at(-1)).toEqual({ listening: false, note: 'touch' })
    expect(log.filter((entry) => entry === 'mic:closed')).toHaveLength(1)
  })

  it('a touch lost on a short press also closes, rather than leaving an open microphone nobody asked for', () => {
    const { talk, log } = rig()
    talk.down()
    talk.lostPointer()
    expect(talk.listening).toBe(false)
    expect(log).toContain('mic:closed')
  })

  it('a touch lost on the second tap leaves the first press as it was', () => {
    const { talk, log } = rig()
    talk.tap()
    talk.down()
    talk.lostPointer()
    expect(talk.listening).toBe(true)
    expect(log).not.toContain('tell:ptt_cancel')
  })

  it('pressing again before the tail ends carries on with the same sentence', () => {
    const { talk, log, advance } = rig()
    talk.tap()
    talk.tap()
    advance(TAIL_MS / 2)
    talk.down()
    advance(HOLD_MS + 10)
    talk.up()
    advance(TAIL_MS)
    expect(log.filter((entry) => entry === 'tell:ptt_start')).toHaveLength(1)
    expect(log.filter((entry) => entry === 'tell:ptt_end')).toHaveLength(1)
  })

  it('a microphone left open for the limit is closed and dropped', () => {
    const { talk, log, shown, advance } = rig()
    talk.tap()
    advance(MAX_OPEN_MS)
    expect(talk.listening).toBe(false)
    expect(log).toContain('tell:ptt_cancel')
    expect(shown.at(-1)?.note).toBe('long')
  })

  it('the end of the call closes the microphone and tells nobody', () => {
    const { talk, log, advance, pending } = rig()
    talk.tap()
    talk.dispose()
    expect(log.slice(3)).toEqual(['mic:closed'])
    expect(pending()).toBe(0)
    advance(MAX_OPEN_MS)
    expect(log.filter((entry) => entry.startsWith('tell:'))).toEqual(['tell:ptt_start'])
  })

  it('a new press clears the note of the last one', () => {
    const { talk, shown } = rig()
    talk.tap()
    talk.cancel('microphone')
    expect(shown.at(-1)?.note).toBe('microphone')
    talk.tap()
    expect(shown.at(-1)).toEqual({ listening: true, note: null })
  })
})

describe('a turn the service opens or closes by itself', () => {
  it('shows like a press and plays the same tones, and sends nothing back', () => {
    const { talk, log, shown } = rig()
    talk.remote(true, 'voice', null)
    expect(talk.listening).toBe(true)
    expect(log).toEqual(['mic:open', 'tone:start'])
    talk.remote(false, 'voice', 'done')
    expect(talk.listening).toBe(false)
    expect(log).toEqual(['mic:open', 'tone:start', 'mic:closed', 'tone:stop'])
    expect(log.some((entry) => entry.startsWith('tell:'))).toBe(false)
    expect(shown.at(-1)).toEqual({ listening: false, note: null })
  })

  it('the echo of the owner\'s own press is not news: a late "open" after Done does not open it again', () => {
    const { talk, log, advance } = rig()
    talk.tap()
    talk.tap()
    advance(120)
    talk.remote(true, 'button', null)
    expect(talk.listening).toBe(false)
    advance(TAIL_MS)
    talk.remote(false, 'button', 'done')
    expect(log.filter((entry) => entry.startsWith('tell:'))).toEqual([
      'tell:ptt_start',
      'tell:ptt_end'
    ])
  })

  it('a turn the service ends by cancel is shown as ended, nothing sent', () => {
    const { talk, log, shown, advance } = rig()
    talk.tap()
    advance(ECHO_MS + 50)
    talk.remote(false, 'button', 'cancel')
    expect(talk.listening).toBe(false)
    expect(shown.at(-1)).toEqual({ listening: false, note: 'ended' })
    expect(log.filter((entry) => entry.startsWith('tell:'))).toEqual(['tell:ptt_start'])
  })

  it('a turn opened by voice is not an echo even right after a press, and one already open is left alone', () => {
    const { talk, log } = rig()
    talk.tap()
    talk.tap()
    talk.remote(true, 'voice', null)
    expect(talk.listening).toBe(true)
    const before = log.length
    talk.remote(true, 'voice', null)
    expect(log).toHaveLength(before)
  })
})
