import { mkdir, readFile } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'
import type { Count, Settings } from './knowledge-claude-door-types'

export const KNOWLEDGE_WORKER_FILE = 'knowledge-worker.json'
export const KNOWLEDGE_DAILY_TOKENS = 400_000

const words = (value: unknown): value is string => typeof value === 'string' && value.length > 0

export const isKnowledgeModel = (model: string): boolean =>
  /^claude-(?:haiku|sonnet)-[\d-]+$/.test(model)

export async function readKnowledgeWorkerSettings(folder: string | null): Promise<Settings | null> {
  if (!folder) {
    return null
  }
  try {
    const value: {
      on?: unknown
      program?: unknown
      script?: unknown
      args?: unknown
      models?: { small?: unknown; large?: unknown }
      dailyTokens?: unknown
    } | null = JSON.parse(await readFile(join(folder, KNOWLEDGE_WORKER_FILE), 'utf8'))
    const { on, program, script, args, models, dailyTokens } = value ?? {}
    const { small, large } = models ?? {}
    if (
      on !== true ||
      !words(script) ||
      !isAbsolute(script) ||
      !words(small) ||
      !words(large) ||
      !isKnowledgeModel(small) ||
      !isKnowledgeModel(large)
    ) {
      return null
    }
    const asked = typeof dailyTokens === 'number' && dailyTokens >= 0 ? dailyTokens : 0
    return {
      ...(words(program) && isAbsolute(program) ? { program } : {}),
      script,
      args: Array.isArray(args) ? args.filter(words) : [],
      models: { small, large },
      dailyTokens: Math.min(asked, KNOWLEDGE_DAILY_TOKENS)
    }
  } catch {
    return null
  }
}

/** Counts persist before a reply starts. Each write retains the order of the in-memory changes. */
export class KnowledgeWorkerUsage {
  private count: Count | null = null
  private loaded: Promise<void> | null = null
  private writes = Promise.resolve()

  constructor(
    private readonly folder: () => string | null,
    private readonly now: () => number
  ) {}

  ready(): Promise<void> {
    return (this.loaded ??= this.read())
  }

  saved(): Promise<void> {
    return this.writes
  }

  current(): Count {
    const day = new Date(this.now()).toLocaleDateString('sv')
    this.count ??= { day, tokens: 0, waitUntil: 0 }
    if (this.count.day !== day) {
      this.count = { ...this.count, day, tokens: 0 }
    }
    return this.count
  }

  add(tokens: number): void {
    const count = this.current()
    count.tokens = Math.max(0, count.tokens + tokens)
    this.keep()
  }

  waitUntil(at: number): void {
    const count = this.current()
    count.waitUntil = Math.max(count.waitUntil, at)
    this.keep()
  }

  private file(): string | null {
    const folder = this.folder()
    return folder ? join(folder, 'knowledge-claude', 'use.json') : null
  }

  private async read(): Promise<void> {
    const file = this.file()
    if (!file) {
      return
    }
    try {
      const kept: Partial<Count> | null = JSON.parse(await readFile(file, 'utf8'))
      if (typeof kept?.day === 'string' && Number.isFinite(kept.tokens)) {
        this.count = {
          day: kept.day,
          tokens: Number(kept.tokens),
          waitUntil: Number(kept.waitUntil) || 0
        }
      }
    } catch {
      // A missing or unreadable count starts from zero, as on a fresh profile.
    }
  }

  private keep(): void {
    const file = this.file()
    if (!file) {
      return
    }
    const contents = JSON.stringify(this.current())
    this.writes = this.writes
      .then(async () => {
        await mkdir(dirname(file), { recursive: true, mode: 0o700 })
        await writeFileDurable(durableWriteTempPath(file), file, contents, 0o600)
      })
      .catch(() => {
        // The count goes on in memory when it cannot be kept on disk.
      })
  }
}
