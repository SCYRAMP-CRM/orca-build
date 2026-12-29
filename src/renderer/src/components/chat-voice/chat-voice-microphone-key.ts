// Which microphone this is, for "Only your words": a voice sample made on one microphone fits another badly, so each has its own.
// The voice service gets a one-way hash, never the microphone's name.
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'

const MARK = 'orca.chatVoice.browser'

/** A random mark of this browser: two computers may both have a "Headset". */
export function browserMark(): string {
  try {
    const kept = localStorage.getItem(MARK)
    if (kept) {
      return kept
    }
    const made = createNonSecureContextUuid()
    localStorage.setItem(MARK, made)
    return made
  } catch {
    return ''
  }
}

/** "Default" stands for a real microphone, and may stand for another one tomorrow: the real one's name where the browser tells it. */
async function microphoneName(track: MediaStreamTrack): Promise<string> {
  const { deviceId } = track.getSettings()
  const found = (await navigator.mediaDevices.enumerateDevices()).filter(
    (device) => device.kind === 'audioinput'
  )
  const own = found.find((device) => device.deviceId === deviceId)
  if (!own || !['default', 'communications'].includes(own.deviceId)) {
    return own?.label || track.label
  }
  const real = found.find(
    (device) =>
      device.groupId === own.groupId && !['default', 'communications'].includes(device.deviceId)
  )
  return real?.label || own.label || track.label
}

/** 32 hex characters, or '' where the browser cannot say: then the sample made without a name is used. */
export async function microphoneKey(track: MediaStreamTrack): Promise<string> {
  try {
    const text = new TextEncoder().encode(`${browserMark()}|${await microphoneName(track)}`)
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', text))
    return Array.from(hash.slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('')
  } catch {
    return ''
  }
}

/** Tells when the call's sound comes from another microphone than before (a headset plugged in while "default" is used). */
export function watchMicrophone(
  track: MediaStreamTrack,
  first: string,
  changed: (key: string) => void
): () => void {
  let last = first
  let gone = false
  const look = () =>
    void microphoneKey(track).then((key) => {
      if (!gone && key && key !== last) {
        last = key
        changed(key)
      }
    })
  navigator.mediaDevices?.addEventListener?.('devicechange', look)
  return () => {
    gone = true
    navigator.mediaDevices?.removeEventListener?.('devicechange', look)
  }
}
