import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

const Settings = z.object({
  /** Where the tree lives. Its own folder, because it must stay out of releases and backups. */
  dir: z.string().refine(isAbsolute),
  port: z.number().int().min(1024).max(65_535).default(16_840),
  /** The language model for search by meaning; without it the rest works. */
  modelDir: z.string().refine(isAbsolute).optional()
})
export type KnowledgeSettings = z.infer<typeof Settings>

/** `knowledge.json` in the profile switches the tree on. Without it nothing is started or written. */
export function readKnowledgeSettings(profile: string | undefined): KnowledgeSettings | null {
  const file = profile && join(profile, 'knowledge.json')
  if (!file || !existsSync(file)) {
    return null
  }
  try {
    const parsed = Settings.safeParse(JSON.parse(readFileSync(file, 'utf8')))
    return parsed.success ? parsed.data : null
  } catch {
    // A file that cannot be read or is cut off counts as not set up: nothing starts and nothing fails.
    return null
  }
}

/** The engine is plain TypeScript that Node runs as it is; a release carries the folder beside `out`. */
export function findKnowledgeEngine(
  from = fileURLToPath(new URL('.', import.meta.url))
): string | null {
  let dir = from
  for (let step = 0; step < 12; step += 1) {
    const candidate = join(dir, 'src', 'knowledge-engine', 'main.ts')
    if (existsSync(candidate)) {
      return candidate
    }
    if (dirname(dir) === dir) {
      return null
    }
    dir = dirname(dir)
  }
  return null
}
