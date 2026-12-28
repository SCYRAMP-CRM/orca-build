// The short tone that says the call was ended by voice ("cut the call"): the voice itself says nothing.
// It is played here, on the page, after the call's own sound has been released.

const TONE_HZ = 660
const TONE_SECONDS = 0.18
const TONE_VOLUME = 0.12

export function playChatVoiceHangupTone(): void {
  if (typeof AudioContext === 'undefined') {
    return
  }
  try {
    const context = new AudioContext()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.value = TONE_HZ
    const now = context.currentTime
    // A quick fade in and out, so it ends without a click.
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(TONE_VOLUME, now + 0.02)
    gain.gain.linearRampToValueAtTime(0, now + TONE_SECONDS)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(now)
    oscillator.stop(now + TONE_SECONDS + 0.02)
    oscillator.onended = () => void context.close()
  } catch {
    // No sound available: the call has ended all the same.
  }
}

/** A short, quiet tone: higher when the microphone opens, lower when it closes. */
export function playChatVoiceTone(context: AudioContext, kind: 'start' | 'stop'): void {
  try {
    void context.resume()
    const now = context.currentTime
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.value = kind === 'start' ? 880 : 587
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(0.12, now + 0.01)
    gain.gain.linearRampToValueAtTime(0, now + 0.09)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(now)
    oscillator.stop(now + 0.1)
  } catch {
    // No sound output: the screen still shows the state.
  }
}
