import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { spawnProcess } from '@orca/process-host'
import type { Core } from './core.ts'

export const MODEL = 'Xenova/multilingual-e5-small'
/** A new model gets a new name here, and every vector is made again in the background. */
export const MODEL_NAME = 'e5-small-q8-1'
const LONGEST = 1200
const BATCH = 16
const SLOWEST_QUESTION = 1500

type Waiting = { done: (vectors: Int8Array[]) => void; fail: (error: Error) => void }

/** The one edge to the language model. Without it the engine works, only not by meaning. */
export class Embedder {
  state: 'ready' | 'starting' | 'off' = 'off'
  private child: ChildProcess | null = null
  private readonly waiting = new Map<number, Waiting>()
  private next = 1
  private restarts = 0
  private stopped = false
  private readonly kit: string | undefined
  constructor(kit: string | undefined) {
    this.kit = kit
  }

  start(): void {
    if (!this.kit || !existsSync(join(this.kit, 'models', MODEL)) || this.stopped) {
      return
    }
    this.state = 'starting'
    const script = fileURLToPath(new URL('./embed-process.ts', import.meta.url))
    const child = spawnProcess({
      program: process.execPath,
      args: ['--no-warnings', script, this.kit, MODEL],
      stdio: ['pipe', 'pipe', 'ignore']
    })
    this.child = child
    child.stdin!.on('error', () => {})
    child.on('error', () => this.ended())
    child.on('exit', () => this.ended())
    createInterface({ input: child.stdout! }).on('line', (line) => this.heard(line))
  }

  private heard(line: string): void {
    const said = JSON.parse(line) as {
      ready?: boolean
      id: number
      vectors?: string[]
      error?: string
    }
    if (said.ready) {
      this.state = 'ready'
      return
    }
    const one = this.waiting.get(said.id)
    this.waiting.delete(said.id)
    if (said.vectors) {
      one?.done(said.vectors.map((text) => new Int8Array(Buffer.from(text, 'base64'))))
    } else {
      one?.fail(new Error(said.error))
    }
  }

  private ended(): void {
    if (this.state === 'off') {
      return
    }
    this.state = 'off'
    this.waiting.forEach((one) => one.fail(new Error('The language model stopped.')))
    this.waiting.clear()
    if (!this.stopped && this.restarts++ < 5) {
      setTimeout(() => this.start(), 2000 * this.restarts).unref()
    }
  }

  private send(texts: string[]): Promise<Int8Array[]> {
    return new Promise((done, fail) => {
      if (this.state !== 'ready') {
        fail(new Error('The language model is not ready.'))
        return
      }
      const id = this.next++
      this.waiting.set(id, { done, fail })
      this.child!.stdin!.write(
        `${JSON.stringify({ id, texts: texts.map((text) => text.slice(0, LONGEST)) })}\n`
      )
    })
  }

  /** For a question a person waits for: no meaning is better than a long wait. */
  async one(text: string): Promise<Int8Array | null> {
    if (this.state !== 'ready') {
      return null
    }
    let timer: NodeJS.Timeout | undefined
    const late = new Promise<null>((done) => {
      timer = setTimeout(() => done(null), SLOWEST_QUESTION)
    })
    const made = this.send([text]).then(
      (vectors) => vectors[0]!,
      () => null
    )
    return Promise.race([made, late]).finally(() => clearTimeout(timer))
  }

  /** Gives every text that has no vector one, a few at a time, so questions are never kept waiting. */
  async fill(core: Core): Promise<number> {
    if (this.state !== 'ready') {
      return 0
    }
    const rows = core.store.all(
      `select t.doc id, d.title, d.body from vector_todo t left join doc d on d.id=t.doc
       order by t.doc desc limit ${BATCH}`
    )
    if (rows.length === 0) {
      return 0
    }
    const texts = rows.map(({ title, body }) => [title, body].filter(Boolean).join(': '))
    const vectors = await this.send(texts)
    core.store.write(() => {
      rows.forEach((row, i) => {
        const now = core.store.get('select title, body from doc where id=?', row.id)
        if (now && now.title === row.title && now.body === row.body) {
          core.store.run(
            'insert or replace into vector(doc, model, v) values (?,?,?)',
            row.id,
            MODEL_NAME,
            new Uint8Array(vectors[i]!.buffer)
          )
          core.vectors.set(row.id, vectors[i]!)
        }
        if (!now || (now.title === row.title && now.body === row.body)) {
          core.store.run('delete from vector_todo where doc=?', row.id)
        }
      })
    })
    return rows.length
  }

  stop(): void {
    this.stopped = true
    this.child?.kill()
  }
}
