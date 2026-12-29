// A small WebRTC client for Pipecat's SmallWebRTC transport: one microphone track up, one voice
// track down, and a data channel for the page's messages. Nothing is loaded from outside this page.
import { browserMark, microphoneKey, watchMicrophone } from './chat-voice-microphone-key'
import { CHAT_VOICE_BASE } from './chat-voice-service'
import { playChatVoiceTone } from './chat-voice-tone'

export type ChatVoiceLevels = { mic: number; voice: number }

export type ChatVoiceConnection = {
  send(type: string, data: unknown): void
  /** Opens or closes the microphone: what the mode, the open turn and the mute switch together ask for. Closed, only silence leaves the device. */
  setOpen(open: boolean): void
  /** The noisy place, changed during the call: no automatic volume, voice isolation where the browser has it. */
  setNoisy(noisy: boolean): void
  /** A short tone, heard by the owner only: the microphone opened ('start') or closed ('stop'). */
  tone(kind: 'start' | 'stop'): void
  /** How loud the microphone and the voice are right now, 0 to 1. */
  levels(): ChatVoiceLevels
  close(): void
  /** Whether the browser says it is removing the speaker's sound from the microphone. */
  readonly echoCancellation: boolean
  readonly microphone: string
  /** The call's own microphone, for recording the voice sample: the same sound the call hears, open although the call's is held. */
  sampleMicrophone(): Promise<{ stream: MediaStream; key: string }>
}

export type ChatVoiceHandlers = {
  onOpen(): void
  onMessage(data: Record<string, unknown>): void
  onClose(reason: string): void
  /** The browser or the system took the microphone away for a while (a phone call, another app): the owner's press is over. */
  onMicrophoneLost?(why: 'microphone' | 'connection'): void
}

const GATHER_MAX_MS = 3000

function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') {
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    const done = () => {
      pc.removeEventListener('icegatheringstatechange', check)
      resolve()
    }
    const check = () => {
      if (pc.iceGatheringState === 'complete') {
        done()
      }
    }
    pc.addEventListener('icegatheringstatechange', check)
    setTimeout(done, GATHER_MAX_MS)
  })
}

/** Loudness of a stream, read on demand. */
function meter(context: AudioContext, stream: MediaStream): () => number {
  const analyser = context.createAnalyser()
  analyser.fftSize = 512
  context.createMediaStreamSource(stream).connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  return () => {
    analyser.getFloatTimeDomainData(samples)
    let sum = 0
    for (const sample of samples) {
      sum += sample * sample
    }
    // Speech sits around 0.02 to 0.2; the root makes quiet talking visible.
    return Math.min(1, Math.sqrt(Math.sqrt(sum / samples.length)) * 1.6)
  }
}

/** The microphone settings for a place: in a noisy place no automatic volume, and voice isolation where the browser offers it. */
export function microphoneConstraints(
  noisy: boolean,
  supported?: Record<string, boolean>
): MediaTrackConstraints {
  const known =
    supported ??
    (navigator.mediaDevices?.getSupportedConstraints?.() as Record<string, boolean> | undefined) ??
    {}
  return {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: !noisy,
    ...(noisy && known.voiceIsolation ? { voiceIsolation: true } : {})
  } as MediaTrackConstraints
}

async function openMicrophone(deviceId: string, noisy: boolean): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    // Plain http on any address but this computer's own has no microphone at all.
    throw new Error('This page cannot use the microphone here. Open it over https.')
  }
  const audio = microphoneConstraints(noisy)
  if (deviceId) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: { ...audio, deviceId: { exact: deviceId } }
      })
    } catch (error) {
      // The picked microphone is gone; use the default one.
      if (!(error instanceof DOMException) || error.name !== 'OverconstrainedError') {
        throw error
      }
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio })
}

// Pipecat's data channel messages carry this family name; it is never shown.
const MESSAGE_FAMILY = 'rtvi-ai'

export async function openChatVoiceConnection(
  input: {
    chatKey: string
    settings: Record<string, string>
    microphoneId: string
    bridge: 'pc' | 'page'
    /** The chat's name, for a chat that is not an agent's: the computer's bridge has no other way to know it. */
    title: string
    /** A call that comes back after a drop during a pause starts paused: silent, and deaf except to its three commands. */
    paused?: boolean
  },
  handlers: ChatVoiceHandlers
): Promise<ChatVoiceConnection> {
  // The microphone comes first: the browser then offers its real network addresses.
  const microphone = await openMicrophone(input.microphoneId, input.settings.noisy === 'on')
  const track = microphone.getAudioTracks()[0]!
  const key = await microphoneKey(track)
  // Every call starts in Normal: open. A later switch to Listen and Done closes it (chat-voice-mic.ts decides).
  const pc = new RTCPeerConnection({ iceServers: [] })
  const speaker = new Audio()
  speaker.autoplay = true
  const sound = new AudioContext()
  const micLevel = meter(sound, microphone)
  let voiceLevel = () => 0
  let closed = false
  let blocked = false
  let ping: ReturnType<typeof setInterval> | undefined
  let report: ReturnType<typeof setInterval> | undefined
  let unwatch = () => {}

  const release = () => {
    closed = true
    clearInterval(ping)
    clearInterval(report)
    unwatch()
    for (const local of microphone.getTracks()) {
      local.stop()
    }
    speaker.srcObject = null
    void sound.close()
    pc.close()
  }
  const end = (reason: string) => {
    if (closed) {
      return
    }
    release()
    handlers.onClose(reason)
  }
  track.onmute = () => handlers.onMicrophoneLost?.('microphone')
  track.onended = () => end('The microphone stopped.')

  pc.addTrack(track, microphone)
  const play = () => {
    speaker.play().then(
      () => {
        blocked = false
      },
      () => {
        blocked = true
      }
    )
  }
  pc.ontrack = (event) => {
    const stream = event.streams[0] ?? new MediaStream([event.track])
    speaker.srcObject = stream
    voiceLevel = meter(sound, stream)
    play()
  }
  const channel = pc.createDataChannel('chat', { ordered: true })
  let messageId = 0
  const post = (type: string, data: unknown) => {
    if (channel.readyState !== 'open') {
      return
    }
    messageId += 1
    channel.send(JSON.stringify({ label: MESSAGE_FAMILY, type, id: `p${messageId}`, data }))
  }
  // What the sound does at this end, for the service's timing log: numbers and on/off only.
  const tell = () => {
    void pc.getStats().then((stats) => {
      const numbers = { packets: 0, micPackets: 0, rttMs: 0 }
      for (const stat of stats.values()) {
        if (stat.type === 'inbound-rtp' && stat.kind === 'audio') {
          numbers.packets = stat.packetsReceived ?? 0
        }
        if (stat.type === 'outbound-rtp' && stat.kind === 'audio') {
          numbers.micPackets = stat.packetsSent ?? 0
        }
        if (stat.type === 'candidate-pair' && stat.nominated) {
          numbers.rttMs = Math.round((stat.currentRoundTripTime ?? 0) * 1000)
        }
      }
      post('client-message', {
        t: 'page',
        d: {
          ...numbers,
          playing: !speaker.paused,
          blocked,
          hidden: document.visibilityState === 'hidden',
          micOn: track.enabled && !track.muted && track.readyState === 'live',
          micLevel: Math.round(micLevel() * 1000) / 1000,
          micSilenced: track.muted
        }
      })
    })
  }
  channel.onopen = () => {
    channel.send('ping')
    ping = setInterval(() => {
      if (channel.readyState === 'open') {
        channel.send('ping')
      }
    }, 1000)
    post('client-ready', { version: '2.5.0', about: { library: 'orca-voice' } })
    report = setInterval(() => {
      tell()
      // A browser that refused to start the sound may allow it after the next tap.
      if (blocked) {
        play()
        void sound.resume()
      }
    }, 3000)
    unwatch = watchMicrophone(track, key, (next) =>
      post('client-message', { t: 'microphone', d: { key: next } })
    )
    handlers.onOpen()
  }
  channel.onclose = () => end('The call was closed.')
  channel.onmessage = (event) => {
    let message: Record<string, unknown>
    try {
      message = JSON.parse(String(event.data))
    } catch {
      return
    }
    if (message.type === 'signalling') {
      if ((message.message as { type?: string } | undefined)?.type === 'peerLeft') {
        end('The voice ended the call.')
      }
      return
    }
    if (message.type === 'server-message' && message.data && typeof message.data === 'object') {
      handlers.onMessage(message.data as Record<string, unknown>)
    }
  }
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') {
      end('The sound connection failed.')
    } else if (pc.connectionState === 'disconnected') {
      // The network dropped for a moment: whatever was being said is not going to arrive whole.
      handlers.onMicrophoneLost?.('connection')
    }
  }

  try {
    await pc.setLocalDescription(await pc.createOffer())
    await gathered(pc)
    const response = await fetch(`${CHAT_VOICE_BASE}/api/offer`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sdp: pc.localDescription!.sdp,
        type: pc.localDescription!.type,
        requestData: {
          chat: input.chatKey,
          settings: input.settings,
          bridge: input.bridge,
          title: input.title,
          paused: input.paused === true,
          microphone: key,
          // Which browser this is: a call taken up again here is carried on silently, one from elsewhere is announced.
          device: browserMark(),
          client: 'web'
        }
      })
    })
    if (!response.ok) {
      // The service says in plain words why it refused (not allowed, no subscription free, sign-in ended).
      let message = `The voice service answered ${response.status}.`
      try {
        const body: unknown = await response.json()
        const said =
          body && typeof body === 'object' ? (body as { message?: unknown }).message : null
        if (typeof said === 'string' && said.length > 0 && said.length < 300) {
          message = said
        }
      } catch {
        // No words in the answer: the status is what there is to say.
      }
      throw new Error(message)
    }
    await pc.setRemoteDescription((await response.json()) as RTCSessionDescriptionInit)
  } catch (error) {
    release()
    throw error
  }

  return {
    send: (type, data) => post('client-message', { t: type, d: data }),
    setOpen: (open) => {
      track.enabled = open
    },
    setNoisy: (noisy) => {
      // Only what the browser knows how to change; the service is told separately.
      void track.applyConstraints(microphoneConstraints(noisy)).catch(() => {})
    },
    tone: (kind) => playChatVoiceTone(sound, kind),
    levels: () => ({ mic: track.enabled ? micLevel() : 0, voice: voiceLevel() }),
    close: () => {
      if (!closed) {
        release()
      }
    },
    echoCancellation: Boolean(track.getSettings().echoCancellation),
    microphone: track.label,
    sampleMicrophone: async () => {
      const copy = track.clone()
      copy.enabled = true
      return { stream: new MediaStream([copy]), key: await microphoneKey(track) }
    }
  }
}
