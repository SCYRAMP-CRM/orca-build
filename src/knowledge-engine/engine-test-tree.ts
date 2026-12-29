import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Caller } from './core.ts'
import { Engine, ownerCaller, workerCaller } from './engine.ts'
import type { Row } from './store.ts'

type Ask = (method: string, params?: Record<string, unknown>) => Promise<Row>

/** A tree of its own in a temporary folder, with the owner, the worker and any person as callers. */
export class TestTree {
  readonly folder = mkdtempSync(join(tmpdir(), 'knowledge-'))
  engine = new Engine(this.folder)
  readonly ids: Record<string, string> = {}

  as(caller: Caller): Ask {
    return (method, params) => this.engine.call(caller, method, params) as Promise<Row>
  }
  readonly owner: Ask = (method, params) =>
    this.engine.call(ownerCaller(), method, params) as Promise<Row>
  readonly worker: Ask = (method, params) =>
    this.engine.call(workerCaller, method, params) as Promise<Row>
  person(id: string): Ask {
    return this.as({ who: `crm:${id}`, how: 'screen' })
  }

  async add(name: string, parent: string | null, more: Record<string, unknown> = {}) {
    const out = await this.owner('node.add', {
      name,
      parent: parent === null ? null : this.ids[parent],
      anyway: true,
      ...more
    })
    this.ids[name] = out.card.id
    return out
  }

  /** Scyramp > Services > Feasibility > Consultancy, Teaching, 1cal; Scyramp > Product. */
  async scyramp(): Promise<this> {
    await this.add('Scyramp', null)
    await this.add('Services', 'Scyramp')
    await this.add('Product', 'Scyramp')
    await this.add('Feasibility', 'Services')
    for (const name of ['Consultancy', 'Teaching', '1cal']) {
      await this.add(name, 'Feasibility')
    }
    return this
  }

  async outline(structure = 'main', ask: Ask = this.owner): Promise<string> {
    const { cards } = await ask('tree.open', { structure, node: null, depth: 4 })
    const lines: string[] = []
    const walk = (parent: string | null, depth: number): void => {
      for (const card of cards.filter((one: Row) => one.parent === parent)) {
        lines.push('  '.repeat(depth) + card.name)
        walk(card.id, depth + 1)
      }
    }
    walk(null, 0)
    return lines.join('\n')
  }

  restart(): void {
    this.engine.stop()
    this.engine = new Engine(this.folder)
  }

  end(): void {
    this.engine.stop()
    rmSync(this.folder, { recursive: true, force: true })
  }
}
