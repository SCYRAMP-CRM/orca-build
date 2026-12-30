// What of other people's work the Assistant never sees (step 10 of the plan): items, workers and
// chats that act for someone other than the owner are left out of every answer it reads, and only
// counted ("2 pieces of work of other people"). Private text of one person's chat never reaches
// another person through the Assistant. The program holds this; the rules text alone is not enough.

export type PrivacyFacts = {
  /** Whose work each Dispatch is (the stamp), by id; an id Orca cannot find is missing from the map. */
  starterOf: (dispatchIds: readonly string[]) => ReadonlyMap<string, string | null>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const nonEmptyList = (value: unknown): boolean => Array.isArray(value) && value.length > 0

function dispatchIdsIn(value: unknown, into: Set<string>, depth = 0): void {
  if (depth > 12) {
    return
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      dispatchIdsIn(entry, into, depth + 1)
    }
  } else if (isRecord(value)) {
    if (typeof value.dispatchId === 'string') {
      into.add(value.dispatchId)
    }
    for (const entry of Object.values(value)) {
      dispatchIdsIn(entry, into, depth + 1)
    }
  }
}

/** Positive evidence that an object is someone else's. A worker Orca cannot find counts as someone
 *  else's: unknown is not the owner's. */
function isOthers(
  value: Record<string, unknown>,
  starters: ReadonlyMap<string, string | null>
): boolean {
  if (nonEmptyList(value.actsForAccounts) || nonEmptyList(value.people)) {
    return true
  }
  if ('homeOf' in value && value.homeOf !== 'owner' && value.homeOf !== undefined) {
    return true
  }
  for (const key of ['starter', 'starterPerson', 'starter_person']) {
    const starter = value[key]
    if (typeof starter === 'string' && starter !== 'owner' && starter !== '') {
      return true
    }
  }
  if (typeof value.dispatchId === 'string') {
    if (!starters.has(value.dispatchId)) {
      return true
    }
    const starter = starters.get(value.dispatchId)
    return starter !== null && starter !== undefined && starter !== 'owner'
  }
  return false
}

export type Scrubbed = { value: unknown; hidden: number }

/** The answer without anything of other people's, and how many pieces were left out. */
export function scrubForAssistant(answer: unknown, facts: PrivacyFacts): Scrubbed {
  const ids = new Set<string>()
  dispatchIdsIn(answer, ids)
  const starters = ids.size > 0 ? facts.starterOf([...ids]) : new Map<string, string | null>()
  let hidden = 0
  const walk = (value: unknown, depth: number): unknown => {
    if (depth > 12) {
      return value
    }
    if (Array.isArray(value)) {
      const kept: unknown[] = []
      for (const entry of value) {
        if (isRecord(entry) && isOthers(entry, starters)) {
          hidden += 1
        } else {
          kept.push(walk(entry, depth + 1))
        }
      }
      return kept
    }
    if (isRecord(value)) {
      const copy: Record<string, unknown> = {}
      for (const [key, entry] of Object.entries(value)) {
        if (isRecord(entry) && isOthers(entry, starters)) {
          hidden += 1
        } else {
          copy[key] = walk(entry, depth + 1)
        }
      }
      return copy
    }
    return value
  }
  if (isRecord(answer) && isOthers(answer, starters)) {
    return { value: { hidden: 'This belongs to someone else, so you cannot read it.' }, hidden: 1 }
  }
  const value = walk(answer, 0)
  return {
    value:
      hidden > 0 && isRecord(value)
        ? {
            ...value,
            otherPeople: `${hidden} piece${hidden > 1 ? 's' : ''} of work of other people, not shown`
          }
        : value,
    hidden
  }
}

export function otherPeopleLine(count: number): string {
  return `${count} piece${count > 1 ? 's' : ''} of work of other people`
}
