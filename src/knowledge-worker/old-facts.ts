import type { Numbers } from './apply-plan.ts'
import type { Engine, Plan } from './types.ts'

/**
 * The engine marks a fact as old when a record behind it changed. After the night's reading it is clear which way it goes: the same
 * words still come out of the record, then the fact is confirmed with today's date; other words came out, then the old one ends.
 * `readable` are the texts Claude reads, `reworded` those whose words changed since the last run.
 * Jobs for placing records are closed here too: the plan has placed them by rule.
 */
export async function settleOldFacts(
  engine: Engine,
  plan: Plan,
  readable: Set<string>,
  reworded: Set<string>,
  numbers: Numbers
): Promise<void> {
  const planned = new Set(plan.nodes.flatMap((node) => node.facts.map((fact) => fact.text)))
  const seen = new Set<string>()
  for (;;) {
    const { jobs } = await engine.call('work.next', { limit: 200 })
    const fresh = (
      jobs as {
        id: string
        kind: string
        nodes: string[]
        entries: { type: string; id: string }[]
        text: string
      }[]
    ).filter((job) => !seen.has(job.id))
    if (fresh.length === 0) {
      return
    }
    for (const job of fresh) {
      seen.add(job.id)
      if (job.kind === 'link') {
        await engine.call('work.done', { id: job.id, note: 'placed by rule' })
        continue
      }
      const factId = job.kind === 'summary' ? /f_\w+/.exec(job.text)?.[0] : undefined
      if (!factId || !job.nodes[0]) {
        continue
      }
      const { facts } = await engine.call('node.get', { structure: 'main', id: job.nodes[0] })
      const fact = (
        facts as { id: string; text: string; old: boolean; source: { ref: string | null } }[]
      ).find((entry) => entry.id === factId)
      if (fact?.old) {
        const drawn = fact.source.ref !== null && readable.has(`crm:${fact.source.ref}`)
        if (planned.has(fact.text) || (drawn && !reworded.has(`crm:${fact.source.ref}`))) {
          await engine.call('fact.replace', { id: fact.id, text: fact.text })
          numbers.factsConfirmed = (numbers.factsConfirmed ?? 0) + 1
        } else {
          await engine.call('fact.end', { id: fact.id })
          numbers.factsEnded = (numbers.factsEnded ?? 0) + 1
        }
      }
      await engine.call('work.done', { id: job.id })
    }
  }
}
