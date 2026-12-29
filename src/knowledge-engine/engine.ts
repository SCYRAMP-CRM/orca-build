import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { call } from './api.ts'
import { Core, WORKER, type Caller } from './core.ts'
import { Embedder, MODEL_NAME } from './embed.ts'
import { OWNER } from './memory.ts'
import { Store } from './store.ts'
import { VectorIndex } from './vector-index.ts'

/** Meanings from another model cannot be compared with new ones, so every text is read again. */
function forgetOldModel(store: Store): void {
  if (store.get("select value from meta where key='model'")?.value !== MODEL_NAME) {
    store.write(() => {
      store.run('delete from vector where model<>?', MODEL_NAME)
      store.run(
        'insert or ignore into vector_todo(doc) select id from doc where id not in (select doc from vector)'
      )
      store.run("insert or replace into meta(key, value) values ('model', ?)", MODEL_NAME)
    })
  }
}

/** The engine without its web edge: what tests, the server and tools all start. */
export class Engine {
  readonly core: Core
  readonly embedder: Embedder
  private filling: NodeJS.Timeout | undefined
  private stopped = false

  constructor(folder: string, kit?: string) {
    mkdirSync(folder, { recursive: true })
    const store = new Store(join(folder, 'tree.db'))
    const vectors = new VectorIndex()
    forgetOldModel(store)
    vectors.load(store, MODEL_NAME)
    this.core = new Core(store, vectors, folder)
    // The first look at a big tree is built now, not while somebody waits for it.
    this.core.view(ownerCaller())
    this.embedder = new Embedder(kit)
    this.embedder.start()
    this.fillLater(500)
  }

  private fillLater(wait: number): void {
    if (this.stopped) {
      return
    }
    this.filling = setTimeout(async () => {
      const made = await this.embedder.fill(this.core).catch(() => 0)
      this.fillLater(made > 0 ? 5 : 1000)
    }, wait)
    this.filling.unref()
  }

  call(caller: Caller, method: string, params: unknown = {}): Promise<unknown> {
    if (method === 'health') {
      return Promise.resolve(this.health())
    }
    return call(this.core, caller, method, params, (text) => this.embedder.one(text))
  }

  health() {
    const waiting = this.core.store.get('select count(*) c from vector_todo')!.c
    return {
      ready: true,
      nodes: this.core.memory.nodes.size,
      meaning: this.embedder.state,
      waiting,
      change: this.core.lastChange()
    }
  }

  stop(): void {
    this.stopped = true
    clearTimeout(this.filling)
    this.embedder.stop()
    this.core.store.close()
  }
}

/** Two keys, made once: one for the Orca server, one for the overnight worker. */
export function tokenFile(folder: string, name: 'owner' | 'worker'): string {
  const path = join(folder, `${name}.token`)
  if (!existsSync(path)) {
    writeFileSync(path, randomBytes(32).toString('hex'), { mode: 0o600 })
  }
  return readFileSync(path, 'utf8').trim()
}

export const ownerCaller = (how: Caller['how'] = 'screen'): Caller => ({ who: OWNER, how })
export const workerCaller: Caller = { who: WORKER, how: 'worker' }
