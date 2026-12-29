import { createRequire } from 'node:module'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import { toSmall } from './vector-index.ts'

// The language model alone, so its memory and its crashes stay out of the engine. One JSON line in, one out.
const kit = process.argv[2]!
const model = process.argv[3]!
const require = createRequire(join(kit, 'package.json'))
const { env, pipeline } = await import(
  pathToFileURL(require.resolve('@huggingface/transformers')).href
)
env.allowRemoteModels = false
env.localModelPath = join(kit, 'models')
const run = await pipeline('feature-extraction', model, {
  dtype: 'q8',
  session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 }
})
process.stdout.write('{"ready":true}\n')
for await (const line of createInterface({ input: process.stdin })) {
  const { id, texts } = JSON.parse(line) as { id: number; texts: string[] }
  try {
    const out = await run(
      texts.map((text) => `query: ${text}`),
      { pooling: 'mean', normalize: true }
    )
    const size = out.dims[1]
    const vectors = texts.map((_, i) =>
      Buffer.from(toSmall(out.data.subarray(i * size, (i + 1) * size)).buffer).toString('base64')
    )
    process.stdout.write(`${JSON.stringify({ id, vectors })}\n`)
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ id, error: String(error).slice(0, 300) })}\n`)
  }
}
