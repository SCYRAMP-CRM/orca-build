import { serve } from './server.ts'

// node src/knowledge-engine/main.ts — folder, port and model kit come from the environment.
const folder = process.env.ORCA_KNOWLEDGE_DIR
if (!folder) {
  console.error('Set ORCA_KNOWLEDGE_DIR to the folder of the tree.')
  process.exit(2)
}
const running = await serve(
  folder,
  Number(process.env.ORCA_KNOWLEDGE_PORT ?? 16840),
  process.env.ORCA_KNOWLEDGE_MODEL_DIR
)
console.log(`knowledge engine on 127.0.0.1:${running.port}`)

let stopping = false
const stop = (): void => {
  if (!stopping) {
    stopping = true
    void running.close().then(() => process.exit(0))
  }
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
if (process.env.ORCA_KNOWLEDGE_PARENT === '1') {
  // Orca holds this pipe open; when Orca is gone the engine closes its file and ends.
  process.stdin.on('end', stop).on('close', stop).resume()
}
