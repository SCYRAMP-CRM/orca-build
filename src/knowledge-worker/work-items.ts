import type { Numbers } from './apply-plan.ts'
import { makeTopics, type Piece } from './place-pieces.ts'
import { Draft, ROOT } from './rules/draft.ts'
import { nice, sameName } from './rules/book.ts'
import { safeText } from './safe-text.ts'
import type { OrcaItem } from './sources/orca-store.ts'
import type { WorkerState } from './state.ts'
import type { Claude, Plan } from './types.ts'

const slug = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')
const STATUS: Record<string, string> = {
  needs_you: 'Needs you',
  planned: 'Planned',
  working: 'Working',
  waiting: 'Waiting',
  done: 'Done',
  canceled: 'Cancelled'
}

/** The product an issue is about: the one named like its bot, else Orca itself. */
export function productOf(plan: Plan, bot: string): string {
  const named = plan.nodes.find(
    (node) =>
      node.key.startsWith('crm:codebases:') && sameName(node.name, bot.replace(/\s*bot$/i, ''))
  )
  return named?.key ?? 'orca:product'
}

/**
 * Issues are sorted once into topics (parts of the product), the new ones into the topics that are there. What the sorting said is
 * remembered by issue, so an issue never wanders from night to night.
 */
export async function sortItems(
  claude: Claude,
  state: WorkerState,
  plan: Plan,
  items: OrcaItem[],
  numbers: Numbers
): Promise<void> {
  const byProduct = new Map<string, Piece[]>()
  for (const item of items) {
    if (state.mark(`topic:${item.uid}`) === null) {
      const product = productOf(plan, item.bot)
      const title = safeText(item.title)
      byProduct.set(product, [
        ...(byProduct.get(product) ?? []),
        { key: item.uid, title, hint: '' }
      ])
    }
  }
  for (const [product, pieces] of byProduct) {
    const names: string[] = JSON.parse(state.mark(`topics:${product}`) ?? '[]')
    if (pieces.length < 12 && names.length === 0) {
      continue
    }
    const topics = await makeTopics(
      claude,
      plan.nodes.find((node) => node.key === product)?.name ?? 'Orca',
      pieces,
      names,
      3,
      names.length > 0 ? 'small' : 'large'
    )
    for (const topic of topics) {
      const known = names.find((name) => sameName(name, topic.name))
      if (!known) {
        names.push(topic.name)
      }
      for (const uid of topic.members) {
        state.setMark(`topic:${uid}`, known ?? topic.name)
      }
    }
    for (const piece of pieces) {
      if (state.mark(`topic:${piece.key}`) === null) {
        state.setMark(`topic:${piece.key}`, '')
      }
    }
    state.setMark(`topics:${product}`, JSON.stringify(names))
    numbers.issuesSorted = (numbers.issuesSorted ?? 0) + pieces.length
  }
}

/** Nodes and links for the issues, added to the plan of the CRM. */
export function planItems(plan: Plan, state: WorkerState, items: OrcaItem[]): void {
  if (items.length === 0) {
    return
  }
  const draft = new Draft()
  for (const node of plan.nodes) {
    draft.node(node)
  }
  if (!draft.has(ROOT)) {
    return
  }
  const known = plan.nodes.length
  draft.node({ key: 'top:product', name: 'Product', kind: 'group', parent: ROOT })
  for (const item of items) {
    const product = productOf(plan, item.bot)
    if (product === 'orca:product') {
      draft.node({ key: product, name: 'Orca', kind: 'thing', parent: 'top:product' })
    }
    const topic = state.mark(`topic:${item.uid}`)
    const node = topic
      ? draft.node({
          key: `topic:${product}:${slug(topic)}`,
          name: nice(topic),
          kind: 'thing',
          parent: product
        }).key
      : product
    draft.link({
      key: `${node}>item:${item.uid}`,
      node,
      section: 'tasks',
      ref: { kind: 'orca_item', id: item.uid },
      title: `#${item.number} ${safeText(item.title)}`.slice(0, 200),
      sub: STATUS[item.status] ?? nice(item.status),
      at: item.updatedAt
    })
  }
  plan.nodes.push(...draft.plan.nodes.slice(known))
  plan.links.push(...draft.plan.links)
}
