import type { Entry, LinkPlan, NodePlan, Plan } from '../types.ts'
import { day, sameName } from './book.ts'

/** What the rules write into while they walk the records. */
export class Draft {
  readonly plan: Plan = {
    nodes: [],
    links: [],
    related: [],
    figures: [],
    looseTasks: [],
    aliases: [],
    spots: []
  }
  private readonly keys = new Map<string, NodePlan>()
  private readonly same = new Map<string, string>()

  node(node: Omit<NodePlan, 'facts'> & { facts?: NodePlan['facts'] }): NodePlan {
    const known = this.keys.get(this.at(node.key))
    if (known) {
      return known
    }
    const made = {
      ...node,
      parent: node.parent === null ? null : this.at(node.parent),
      facts: node.facts ?? []
    }
    this.keys.set(node.key, made)
    this.plan.nodes.push(made)
    return made
  }

  /** The key of the node a record has, its own or the one it shares. */
  at(key: string): string {
    return this.same.get(key) ?? key
  }

  has(key: string): boolean {
    return this.keys.has(this.at(key))
  }

  /** This record is the same thing as the node `of`. */
  alias(key: string, of: string): void {
    this.same.set(key, this.at(of))
    this.plan.aliases.push([key, this.at(of)])
  }

  named(name: string, kinds: string[]): NodePlan | undefined {
    return this.plan.nodes.find(
      (node) => kinds.some((kind) => node.key.startsWith(kind)) && sameName(node.name, name)
    )
  }

  move(key: string, parent: string): void {
    const node = this.keys.get(this.at(key))
    if (node && this.has(parent) && this.at(parent) !== node.key) {
      node.parent = this.at(parent)
    }
  }

  fact(node: string, name: string, text: string, from: Entry): void {
    this.keys.get(this.at(node))?.facts.push({
      key: `${node}:${name}`,
      text,
      from: [{ type: from.type, id: from.id }],
      at: from.changed
    })
  }

  link(link: LinkPlan): void {
    if (this.has(link.node)) {
      this.plan.links.push({ ...link, node: this.at(link.node) })
    }
  }

  crmLink(
    node: string,
    section: LinkPlan['section'],
    entry: Entry,
    title: string,
    sub: string,
    at: string
  ): void {
    this.link({
      key: `${node}>crm:${entry.type}:${entry.id}`,
      node,
      section,
      ref: { kind: 'crm', id: entry.id, type: entry.type },
      title: title.slice(0, 200) || '(no name)',
      sub: sub || null,
      at: day(at)
    })
  }

  relate(a: string, b: string, label: string): void {
    const [one, other] = [this.at(a), this.at(b)]
    if (
      one !== other &&
      this.keys.has(one) &&
      this.keys.has(other) &&
      this.keys.get(one)!.parent !== other
    ) {
      this.plan.related.push({ a: one, b: other, label })
    }
  }
}

export const keyOf = (entry: Entry): string => `crm:${entry.type}:${entry.id}`
export const ROOT = 'root'

/** The parts of one service, wherever a record names them: `consultancy`, `teaching`, `app` ... */
export function pillarKey(service: string, pillar: string): string {
  return `pillar:${service}:${pillar.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}`
}

/** `new`, `0`, `.` and the like were typed to get past a field: a note says something in words. */
export const tidyNote = (text: string): string =>
  (text.match(/\p{L}{3,}/gu) ?? []).length >= 3 ? text : ''
