import { hashOf } from './sources/units.ts'
import { many } from './engine-client.ts'
import type { WorkerState } from './state.ts'
import type { Engine, Plan } from './types.ts'

export type Numbers = Record<string, number>
const add = (numbers: Numbers, name: string, by: number): void => {
  numbers[name] = (numbers[name] ?? 0) + by
}

/**
 * Brings the tree up to the plan: adds what is not there, sends what was reworded, and touches nothing else. Every piece carries the
 * key of its record, so a run that broke off in the middle is simply done again. Returns the node id of every key.
 */
export async function applyPlan(
  engine: Engine,
  state: WorkerState,
  plan: Plan,
  numbers: Numbers
): Promise<Map<string, string>> {
  const ids = await knownNodes(
    engine,
    plan.nodes.map((node) => node.key)
  )
  await addNodes(engine, plan, ids, numbers)
  for (const [record, node] of plan.aliases) {
    const id = ids.get(node)
    if (id) {
      ids.set(record, id)
    }
  }
  await rename(engine, state, plan, ids, numbers)
  await followStages(engine, state, plan, ids, numbers)
  await addFacts(engine, state, plan, ids, numbers)
  await addLinks(engine, state, plan, ids, numbers)
  return ids
}

async function knownNodes(engine: Engine, keys: string[]): Promise<Map<string, string>> {
  const ids = new Map<string, string>()
  for (let i = 0; i < keys.length; i += 1000) {
    const { found } = await engine.call('node.byKey', { keys: keys.slice(i, i + 1000) })
    for (const { key, id } of found as { key: string; id: string }[]) {
      ids.set(key, id)
    }
  }
  return ids
}

/** Parents before children, one level at a time: a level is one write. */
async function addNodes(
  engine: Engine,
  plan: Plan,
  ids: Map<string, string>,
  numbers: Numbers
): Promise<void> {
  let left = plan.nodes.filter((node) => !ids.has(node.key))
  while (left.length > 0) {
    const ready = left.filter(
      (node) =>
        (node.parent === null || ids.has(node.parent)) && (!node.after || ids.has(node.after))
    )
    if (ready.length === 0) {
      add(numbers, 'nodesWithoutParent', left.length)
      return
    }
    const answers = await many(
      engine,
      ready.map((node) => ({
        method: 'node.add',
        params: {
          structure: 'main',
          key: node.key,
          name: node.name,
          kind: node.kind,
          parent: node.parent === null ? null : ids.get(node.parent),
          ...(node.after ? { after: ids.get(node.after) } : {}),
          rel: node.rel ?? 'part',
          ...(node.note ? { note: node.note } : {}),
          anyway: true
        }
      }))
    )
    answers.forEach((answer, i) => {
      if (answer.data) {
        ids.set(ready[i]!.key, answer.data.card.id)
        add(numbers, 'nodesAdded', 1)
      } else {
        add(numbers, 'nodesRefused', 1)
      }
    })
    const before = left.length
    left = left.filter((node) => !ids.has(node.key) && !ready.includes(node))
    if (left.length === before) {
      return
    }
  }
}

/** A record got another name: Main follows, unless a person renamed the node since. */
async function rename(
  engine: Engine,
  state: WorkerState,
  plan: Plan,
  ids: Map<string, string>,
  numbers: Numbers
): Promise<void> {
  const renames: { id: string; name: string; key: string }[] = []
  for (const node of plan.nodes) {
    const id = ids.get(node.key)
    const last = state.mark(`name:${node.key}`)
    if (id && last === null) {
      state.setMark(`name:${node.key}`, node.name)
    } else if (id && last !== node.name) {
      const { card } = await engine.call('node.get', { structure: 'main', id })
      if (card.name === last) {
        renames.push({ id, name: node.name, key: node.key })
      } else {
        state.setMark(`name:${node.key}`, node.name)
      }
    }
  }
  if (renames.length > 0) {
    await engine.call('main.apply', {
      title: 'Names changed in the CRM',
      why: 'These records got another name in the CRM.',
      moves: [],
      groups: [],
      renames: renames.map(({ id, name }) => ({ id, name }))
    })
    for (const { key, name } of renames) {
      state.setMark(`name:${key}`, name)
    }
    add(numbers, 'renamed', renames.length)
  }
}

/** A project that is finished now, or taken up again, goes to the group of its new stage, if it still stands where the records put it. */
async function followStages(
  engine: Engine,
  state: WorkerState,
  plan: Plan,
  ids: Map<string, string>,
  numbers: Numbers
): Promise<void> {
  const moves: { id: string; parent: string }[] = []
  for (const { key, stage, parent } of plan.spots) {
    const id = ids.get(key)
    const to = ids.get(parent)
    const before = JSON.parse(state.mark(`spot:${key}`) ?? 'null') as {
      stage: string
      parent: string
    } | null
    if (id && to && before && before.parent !== parent) {
      const { card } = await engine.call('node.get', { structure: 'main', id })
      if (
        card.parent === ids.get(before.parent) ||
        (await stillThere(engine, before.parent, card.parent))
      ) {
        moves.push({ id, parent: to })
      }
    }
    if (id && to && (before?.stage !== stage || before.parent !== parent)) {
      state.setMark(`spot:${key}`, JSON.stringify({ stage, parent }))
    }
  }
  if (moves.length > 0) {
    await engine.call('main.apply', {
      title: 'Projects at another stage',
      why: 'The stage of these projects was changed in the CRM.',
      moves,
      groups: [],
      renames: []
    })
    add(numbers, 'stagesFollowed', moves.length)
  }
}

/** The group of the old stage may not be in this plan any more, because nothing is left in it. */
async function stillThere(engine: Engine, key: string, id: string | null): Promise<boolean> {
  const { found } = await engine.call('node.byKey', { keys: [key] })
  return id !== null && (found as { id: string }[])[0]?.id === id
}

async function sendNew(
  engine: Engine,
  state: WorkerState,
  pieces: { key: string; hash: string; method: string; params: Record<string, unknown> }[]
): Promise<number> {
  const fresh = pieces.filter((piece) => !state.isDone(piece.key, piece.hash))
  const answers = await many(engine, fresh)
  let sent = 0
  answers.forEach((answer, i) => {
    if (answer.data) {
      state.setDone(fresh[i]!.key, fresh[i]!.hash)
      sent += 1
    }
  })
  return sent
}

async function addFacts(
  engine: Engine,
  state: WorkerState,
  plan: Plan,
  ids: Map<string, string>,
  numbers: Numbers
): Promise<void> {
  const pieces = plan.nodes.flatMap((node) =>
    node.facts
      .filter(() => ids.has(node.key))
      .map((fact) => {
        const hash = hashOf(fact.text)
        return {
          key: `fact:${fact.key}`,
          hash,
          method: 'fact.add',
          params: {
            // The wording is part of the key: a changed record gives a new fact, and the engine marks the old one as old.
            key: `${fact.key}:${hash}`,
            node: ids.get(node.key),
            text: fact.text,
            source: {
              kind: 'crm',
              ref: `${fact.from[0]!.type}:${fact.from[0]!.id}`,
              title: null,
              at: fact.at ?? new Date().toISOString()
            },
            madeFrom: fact.from,
            anyway: true
          }
        }
      })
  )
  add(numbers, 'factsFromRecords', await sendNew(engine, state, pieces))
}

async function addLinks(
  engine: Engine,
  state: WorkerState,
  plan: Plan,
  ids: Map<string, string>,
  numbers: Numbers
): Promise<void> {
  const links = plan.links
    .filter((link) => ids.has(link.node))
    .map((link) => ({
      key: `link:${link.key}`,
      hash: hashOf(`${link.title}\n${link.sub}\n${link.at}`),
      method: 'attach.add',
      params: {
        // The key makes a first sending safe to repeat; a reworded link is sent without it, so the engine writes the new words.
        ...(state.knows(`link:${link.key}`) ? {} : { key: link.key }),
        node: ids.get(link.node),
        section: link.section,
        ref: link.ref,
        title: link.title,
        sub: link.sub,
        at: link.at
      }
    }))
  await endMoved(engine, state, plan, numbers)
  add(numbers, 'links', await sendNew(engine, state, links))
  const related = plan.related
    .filter((pair) => ids.has(pair.a) && ids.has(pair.b))
    .map((pair) => ({
      key: `related:${pair.a}>${pair.b}`,
      hash: pair.label,
      method: 'link.add',
      params: { a: ids.get(pair.a), b: ids.get(pair.b), kind: 'related', label: pair.label }
    }))
  add(numbers, 'related', await sendNew(engine, state, related))
  const figures = plan.figures
    .filter((figure) => ids.has(figure.parent))
    .map((figure) => ({
      key: `figure:${figure.key}`,
      hash: hashOf(JSON.stringify(figure.query) + figure.name),
      method: 'saved.add',
      params: { ...figure, parent: ids.get(figure.parent) }
    }))
  add(numbers, 'figures', await sendNew(engine, state, figures))
}

/** A task or issue that found another place leaves the old one: the link there ends, its dates stay. */
async function endMoved(
  engine: Engine,
  state: WorkerState,
  plan: Plan,
  numbers: Numbers
): Promise<void> {
  for (const link of plan.links.filter((entry) => entry.section === 'tasks')) {
    const mark = `where:${link.ref.kind}:${link.ref.type ?? ''}:${link.ref.id}`
    const before = state.mark(mark)
    if (before !== null && before !== link.key) {
      try {
        await engine.call('attach.end', { key: before })
        add(numbers, 'linksEnded', 1)
      } catch {
        // The link was ended by a person already.
      }
    }
    if (before !== link.key) {
      state.setMark(mark, link.key)
    }
  }
}
