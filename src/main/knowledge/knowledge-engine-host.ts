import type { ChildProcess } from 'node:child_process'
import { spawnProcess } from '@orca/process-host'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { KnowledgeReply } from '../../shared/knowledge/knowledge-types'
import { KnowledgeCallError } from './knowledge-call-error'
import {
  findKnowledgeEngine,
  readKnowledgeSettings,
  type KnowledgeSettings
} from './knowledge-settings'

export type KnowledgeAsker = { who: string; how: 'screen' | 'bot' }

const START_LIMIT_MS = 30_000
const CALL_LIMIT_MS = 60_000
/** After a failed start, wait: a page that asks every two seconds must not start a process each time. */
const REST_MS = 10_000

type Options = {
  profile: () => string | undefined
  engine?: () => string | null
  log?: (message: string) => void
}

/** Starts the engine with the first call, passes calls on, and ends it with this server. */
export class KnowledgeEngineHost {
  private child: ChildProcess | null = null
  private starting: Promise<KnowledgeSettings> | null = null
  private failedAt = 0
  private readonly options: Options

  constructor(options: Options) {
    this.options = options
  }

  isSetUp(): boolean {
    return readKnowledgeSettings(this.options.profile()) !== null
  }

  async call(asker: KnowledgeAsker, method: string, params: unknown): Promise<unknown> {
    const settings = await this.running()
    const reply = await this.send(settings, asker, method, params)
    if (!reply.ok) {
      throw new KnowledgeCallError(reply.error.code, reply.error.message)
    }
    return reply.data
  }

  private async send(
    settings: KnowledgeSettings,
    asker: KnowledgeAsker,
    method: string,
    params: unknown
  ): Promise<KnowledgeReply> {
    const key = readFileSync(join(settings.dir, 'owner.token'), 'utf8').trim()
    try {
      const response = await fetch(`http://127.0.0.1:${settings.port}/v1/${method}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${key}`,
          'x-knowledge-who': asker.who,
          'x-knowledge-how': asker.how
        },
        body: JSON.stringify(params ?? {}),
        signal: AbortSignal.timeout(CALL_LIMIT_MS)
      })
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: our own engine, reached with its own key.
      return (await response.json()) as KnowledgeReply
    } catch {
      throw new KnowledgeCallError('not_ready', 'The knowledge tree did not answer. Try again.')
    }
  }

  private running(): Promise<KnowledgeSettings> {
    if (this.starting) {
      return this.starting
    }
    // Not set up here: the plain answer, every time, with no rest and no work.
    if (
      !readKnowledgeSettings(this.options.profile()) ||
      !(this.options.engine ?? findKnowledgeEngine)()
    ) {
      return Promise.reject(
        new KnowledgeCallError('not_ready', 'The knowledge tree is not set up on this computer.')
      )
    }
    if (Date.now() - this.failedAt < REST_MS) {
      return Promise.reject(new KnowledgeCallError('not_ready', 'The knowledge tree is starting.'))
    }
    const attempt = this.start().catch((error: unknown) => {
      this.starting = null
      this.failedAt = Date.now()
      throw error
    })
    this.starting = attempt
    return attempt
  }

  private async start(): Promise<KnowledgeSettings> {
    const settings = readKnowledgeSettings(this.options.profile())
    const engine = (this.options.engine ?? findKnowledgeEngine)()
    if (!settings || !engine) {
      throw new KnowledgeCallError(
        'not_ready',
        'The knowledge tree is not set up on this computer.'
      )
    }
    if (await this.answers(settings)) {
      return settings
    }
    const child = spawnProcess({
      program: process.execPath,
      args: ['--no-warnings', engine],
      env: {
        ...process.env,
        ORCA_KNOWLEDGE_DIR: settings.dir,
        ORCA_KNOWLEDGE_PORT: String(settings.port),
        ORCA_KNOWLEDGE_MODEL_DIR: settings.modelDir ?? '',
        ORCA_KNOWLEDGE_PARENT: '1',
        // This server can be Electron: its own program then runs the engine as plain Node.
        ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {})
      },
      stdio: ['pipe', 'pipe', 'pipe']
    })
    this.child = child
    const log = this.options.log ?? ((message: string) => console.warn(`[knowledge] ${message}`))
    child.stderr.on('data', (chunk: Buffer) => log(chunk.toString('utf8').trim().slice(0, 2000)))
    child.on('exit', () => {
      this.child = null
      this.starting = null
    })
    await new Promise<void>((done, fail) => {
      const stopped = (): void =>
        fail(new KnowledgeCallError('not_ready', 'The knowledge tree could not start.'))
      const timer = setTimeout(() => {
        child.kill()
        stopped()
      }, START_LIMIT_MS)
      child.once('error', stopped)
      child.once('exit', stopped)
      child.stdout.once('data', () => {
        clearTimeout(timer)
        done()
      })
      child.once('exit', () => clearTimeout(timer))
    })
    return settings
  }

  /** One left over from this server's last run is used, not doubled. */
  private async answers(settings: KnowledgeSettings): Promise<boolean> {
    try {
      const reply = await this.send(settings, { who: 'owner', how: 'screen' }, 'health', {})
      return reply.ok
    } catch {
      return false
    }
  }

  stop(): void {
    this.child?.stdin?.end()
  }
}
