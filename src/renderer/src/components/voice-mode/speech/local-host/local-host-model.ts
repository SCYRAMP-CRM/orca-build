import { translate } from '@/i18n/i18n'
// Local transcription runs on the Orca computer (the host this page is connected to), with the
// host's own on-device recogniser (transcribe-cpp) and one of Orca's catalog Whisper models, each
// pinned by hash in the host's catalog (src/main/speech/speech-model-gguf-downloads.ts). Every model
// is its own Listening engine, `local-host:<model id>`: audio for it goes only to that model, every
// dictation names it, and the host's answer must name it back before any audio is sent.

export const LOCAL_HOST_STT_ENGINE_ID = 'local-host'

/** Nemotron supports both live and after-speech input using one download per model. */
export const LOCAL_WHISPER_MODELS = [
  {
    id: 'nemotron-speech-streaming-en-0.6b',
    get label() {
      return translate(
        'auto.components.voice.mode.speech.local.host.local.host.model.c41c2a484c',
        'Nemotron Speech Streaming EN 0.6B (live)'
      )
    }
  },
  {
    id: 'nemotron-3.5-asr-streaming-0.6b',
    get label() {
      return translate(
        'auto.components.voice.mode.speech.local.host.local.host.model.6a388ffc18',
        'Nemotron 3.5 ASR Streaming 0.6B (live)'
      )
    }
  },
  {
    id: 'whisper-tiny',
    get label() {
      return translate(
        'auto.components.voice.mode.speech.local.host.local.host.model.b3076359f7',
        'Whisper Tiny'
      )
    }
  },
  {
    id: 'whisper-base',
    get label() {
      return translate(
        'auto.components.voice.mode.speech.local.host.local.host.model.f4abdfb05c',
        'Whisper Base'
      )
    }
  },
  {
    id: 'whisper-small',
    get label() {
      return translate(
        'auto.components.voice.mode.speech.local.host.local.host.model.05c11c5492',
        'Whisper Small'
      )
    }
  },
  {
    id: 'whisper-medium',
    get label() {
      return translate(
        'auto.components.voice.mode.speech.local.host.local.host.model.5a5bc01c69',
        'Whisper Medium'
      )
    }
  },
  {
    id: 'whisper-large-v3-turbo',
    get label() {
      return translate(
        'auto.components.voice.mode.speech.local.host.local.host.model.906f8e0337',
        'Whisper Large v3 Turbo'
      )
    }
  }
] as const

export type LocalWhisperModelId = (typeof LOCAL_WHISPER_MODELS)[number]['id']

export function isNemotronModel(id: string): boolean {
  return id === 'nemotron-speech-streaming-en-0.6b' || id === 'nemotron-3.5-asr-streaming-0.6b'
}

export const DEFAULT_LOCAL_STT_MODEL_ID: LocalWhisperModelId = 'whisper-large-v3-turbo'

export function isLocalWhisperModelId(id: string): id is LocalWhisperModelId {
  return LOCAL_WHISPER_MODELS.some((model) => model.id === id)
}

export function localEngineId(modelId: LocalWhisperModelId): string {
  return `${LOCAL_HOST_STT_ENGINE_ID}:${modelId}`
}

/** The model of a local engine id, or null for any other engine. */
export function localModelOfEngine(engineId: string): LocalWhisperModelId | null {
  const prefix = `${LOCAL_HOST_STT_ENGINE_ID}:`
  if (!engineId.startsWith(prefix)) {
    return null
  }
  const modelId = engineId.slice(prefix.length)
  return isLocalWhisperModelId(modelId) ? modelId : null
}

export function localModelLabel(modelId: string): string {
  return LOCAL_WHISPER_MODELS.find((model) => model.id === modelId)?.label ?? modelId
}
