import type { NodePlan, Plan } from '../types.ts'
import { ROOT } from './draft.ts'

/** A group for one single thing only adds a step: the thing takes its place, and a group inside a group of one becomes that group. */
export function simplify(plan: Plan): void {
  for (let again = true; again;) {
    again = false
    const children = new Map<string, NodePlan[]>()
    for (const node of plan.nodes) {
      if (node.parent) {
        children.set(node.parent, [...(children.get(node.parent) ?? []), node])
      }
    }
    const linked = new Set([
      ...plan.links.map((link) => link.node),
      ...plan.figures.map((figure) => figure.parent)
    ])
    for (const group of plan.nodes) {
      const [only, more] = children.get(group.key) ?? []
      if (group.kind !== 'group' || !only || more) {
        continue
      }
      if (only.kind === 'group') {
        replace(plan, only.key, group.key)
      } else if (group.parent !== ROOT && group.parent !== null && !linked.has(group.key)) {
        only.parent = group.parent
        replace(plan, group.key, group.parent)
      } else {
        continue
      }
      again = true
      break
    }
  }
}

function replace(plan: Plan, key: string, by: string): void {
  plan.nodes = plan.nodes.filter((node) => node.key !== key)
  for (const node of plan.nodes) {
    if (node.parent === key) {
      node.parent = by
    }
  }
  for (const link of plan.links) {
    if (link.node === key) {
      link.node = by
      link.key = `${by}>${link.key.slice(link.key.indexOf('>') + 1)}`
    }
  }
  for (const place of [...plan.spots, ...plan.figures]) {
    if (place.parent === key) {
      place.parent = by
    }
  }
}
