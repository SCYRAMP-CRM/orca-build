// The transcribe.cpp engines, shared by the bench and by the server the pipeline talks to.
import path from 'node:path'
import { pathToFileURL } from 'node:url'

// The folder holding transcribe-cpp (node/node_modules) and its models, named by the runner's settings.
const cache = process.env.VOICE_SPEECH_CACHE
const { TranscribeModel } = await import(
  pathToFileURL(path.join(cache, 'node/node_modules/transcribe-cpp/dist/index.js')).href
)

export const ENGINES = {
  nemotron: { file: 'nemotron-speech-streaming-en-0.6b-Q8_0.gguf', stream: true },
  'parakeet-unified': { file: 'parakeet-unified-en-0.6b-Q8_0.gguf', stream: false },
  sensevoice: { file: 'SenseVoiceSmall-Q8_0.gguf', stream: false }
}

export async function loadEngine(name, threads = 8) {
  const spec = ENGINES[name]
  if (!spec) {
    throw new Error(`unknown engine ${name}`)
  }
  const model = await TranscribeModel.load(path.join(cache, 'models', spec.file), {
    backend: 'cpu'
  })
  const session = model.createSession({ nThreads: threads })
  const options = name === 'sensevoice' ? { language: 'en', itn: 'on' } : { language: 'en' }
  const join = (chunks) => {
    const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0))
    let at = 0
    for (const c of chunks) {
      all.set(c, at)
      at += c.length
    }
    return all
  }
  const engine = {
    streaming: spec.stream,
    // One spoken turn: feed it audio, then finish() for the words.
    async turn() {
      if (spec.stream) {
        const stream = await session.stream(options)
        return {
          async feed(samples) {
            await stream.feed(samples)
          },
          partial: () => `${stream.text.committed || ''}${stream.text.tentative || ''}`.trim(),
          async finish() {
            await stream.finalize()
            const text = (stream.snapshot.text || '').trim()
            stream.reset()
            return text
          },
          async drop() {
            stream.reset()
          }
        }
      }
      const chunks = []
      return {
        async feed(samples) {
          chunks.push(Float32Array.from(samples))
        },
        partial: () => '',
        async finish() {
          return chunks.length ? (await session.run(join(chunks), options)).text.trim() : ''
        },
        async drop() {
          chunks.length = 0
        }
      }
    },
    close: () => model.dispose()
  }
  await (
    await engine.turn().then(async (t) => {
      await t.feed(new Float32Array(16000))
      return t
    })
  ).finish()
  return engine
}
