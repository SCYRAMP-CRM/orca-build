// What the hold reads from this computer when a call names a script or a link: done without blocking
// Orca's server. The hold itself is a plain function that asks for files one at a time; here it is run
// again after each batch of asynchronous reads until it asks for nothing new.
import { promises as fsp } from 'node:fs'
import { dirname, join } from 'node:path'
import { assistantHold, type AssistantHoldInput } from '../../shared/bots/assistant-hold'
import { MAX_SCRIPT_BYTES } from '../../shared/bots/assistant-hold/types'
import type { HoldDecision } from '../../shared/bots/assistant-hold/types'

const MAX_PASSES = 6
/** Full access follows scripts into the scripts they start, so it may need more rounds. */
const MAX_PASSES_FULL_ACCESS = 20

/** A file's text for the hold: up to 256 KB; a bigger one answers with more than the limit, so the
 *  hold reads it as too large; one that cannot be read answers null. */
export async function readTextForHold(path: string): Promise<string | null> {
  try {
    const stats = await fsp.stat(path)
    if (!stats.isFile()) {
      return null
    }
    if (stats.size > MAX_SCRIPT_BYTES) {
      return ' '.repeat(MAX_SCRIPT_BYTES + 1)
    }
    return await fsp.readFile(path, 'utf8')
  } catch {
    return null
  }
}

/** The real place of a path that may not exist yet: the nearest folder that does, resolved. */
export async function realPathForHold(path: string): Promise<string> {
  let rest = ''
  let current = path
  for (let guard = 0; guard < 64; guard += 1) {
    try {
      return join(await fsp.realpath(current), rest)
    } catch {
      const parent = dirname(current)
      if (parent === current) {
        return path
      }
      rest = join(current.slice(parent.length + 1), rest)
      current = parent
    }
  }
  return path
}

type HoldCall = Omit<AssistantHoldInput, 'readText' | 'realPath'> &
  Partial<Pick<AssistantHoldInput, 'readText' | 'realPath'>>

/** The hold's decision for a call. Reads given by the caller are used as they are (a test); otherwise the
 *  files the call names are read asynchronously, in as many rounds as the call reaches into scripts. */
export async function assistantHoldWithFiles(call: HoldCall): Promise<HoldDecision> {
  if (call.readText && call.realPath) {
    return assistantHold({ ...call, readText: call.readText, realPath: call.realPath })
  }
  const texts = new Map<string, string | null>()
  const reals = new Map<string, string>()
  const passes = call.fullAccess ? MAX_PASSES_FULL_ACCESS : MAX_PASSES
  for (let pass = 0; pass < passes; pass += 1) {
    const askedText = new Set<string>()
    const askedReal = new Set<string>()
    const decision = assistantHold({
      ...call,
      readText: (path) => {
        if (texts.has(path)) {
          return texts.get(path) ?? null
        }
        askedText.add(path)
        return null
      },
      realPath: (path) => {
        const known = reals.get(path)
        if (known !== undefined) {
          return known
        }
        askedReal.add(path)
        return path
      }
    })
    if (askedText.size === 0 && askedReal.size === 0) {
      return decision
    }
    await Promise.all([
      ...[...askedText].map(async (path) => {
        texts.set(path, await readTextForHold(path))
      }),
      ...[...askedReal].map(async (path) => {
        reals.set(path, await realPathForHold(path))
      })
    ])
  }
  // A call that reaches deeper than the rounds allow is not guessed at.
  return { act: 'hold', kind: 'unknown', say: 'Orca could not check this call, so it asks first' }
}
