// Copied from modified Pipecat for the T3 voice layer (only the engines import changed). A small speech-to-text server on loopback: one connection per session, the model is chosen by
// the session's first message and only that model stays loaded (the others are unloaded). It reuses the item 170
// transcribe.cpp engines (engines.mjs, unmodified); the protocol is the same as the item 170 stt_server.mjs.
//   node stt_router.mjs <port>
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { loadEngine } from './engines.mjs'

const require = createRequire(path.join(process.env.VOICE_SPEECH_CACHE, 'node/package.json'))
const { WebSocketServer } = require('ws')
const port = Number(process.argv[2])
let loaded = null // { name, engine }
let loading = Promise.resolve()
async function engineFor(name) {
  loading = loading.then(async () => {
    if (loaded?.name === name) {
      return
    }
    if (loaded) {
      try {
        loaded.engine.close()
      } catch {}
      loaded = null
    }
    loaded = { name, engine: await loadEngine(name) }
  })
  await loading
  return loaded.engine
}
// While a call is open the recogniser runs at High priority, so a busy computer does not make it wait; when the last call closes it goes back
// to Normal. VOICE_STT_PRIORITY=0 switches it off (trials).
let open = 0
const setPriority = (value) => {
  if (process.env.VOICE_STT_PRIORITY === '0') {
    return
  }
  try {
    os.setPriority(0, value)
  } catch {}
}
let turns = 0
new WebSocketServer({ host: '127.0.0.1', port }).on('connection', (socket, request) => {
  if (request.headers.origin) {
    return socket.close()
  }
  if (++open === 1) {
    setPriority(os.constants.priority.PRIORITY_HIGH)
  }
  const send = (event) => socket.readyState === 1 && socket.send(JSON.stringify(event))
  let turn = null,
    queue = Promise.resolve(),
    engine = null
  const step = (work) => {
    queue = queue
      .then(work)
      .catch((error) => send({ type: 'error', error: { message: error.message } }))
  }
  send({ type: 'session.created' })
  socket.on('message', (data) => {
    const event = JSON.parse(data)
    if (event.type === 'session.update') {
      const model = event.session?.model
      return step(async () => {
        engine = await engineFor(model)
        send({ type: 'session.updated' })
      })
    }
    if (event.type === 'input_audio_buffer.append') {
      const pcm = Buffer.from(event.audio, 'base64')
      const samples = Float32Array.from(
        { length: pcm.length >> 1 },
        (_, i) => pcm.readInt16LE(i * 2) / 32768
      )
      return step(async () => {
        turn ||= await engine.turn()
        await turn.feed(samples)
      })
    }
    if (event.type === 'input_audio_buffer.commit') {
      const item_id = `item_${++turns}`
      return step(async () => {
        const current = turn
        turn = null
        const transcript = current ? await current.finish() : ''
        send({
          type: 'conversation.item.input_audio_transcription.completed',
          item_id,
          content_index: 0,
          transcript
        })
      })
    }
    if (event.type === 'input_audio_buffer.clear') {
      step(async () => {
        await turn?.drop()
        turn = null
      })
    }
  })
  socket.on('close', () => {
    if (--open === 0) {
      setPriority(os.constants.priority.PRIORITY_NORMAL)
    }
    step(async () => {
      await turn?.drop()
      turn = null
    })
  })
})
console.log(`stt router ready on 127.0.0.1:${port} (model loads on the first session)`)
