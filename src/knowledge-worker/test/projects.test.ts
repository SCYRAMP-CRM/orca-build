import assert from 'node:assert/strict'
import { test } from 'vitest'
import { makePlan, type Memory } from '../rules/plan.ts'
import type { Entry, Plan } from '../types.ts'

const settings = { rootName: 'Scyramp', start: [] as [string, string][] }
const AREAS = ['Bandra', 'Andheri', 'Malad']
const project = (i: number, status: string, name: string): Entry => ({
  type: 'projects',
  id: `p${i}`,
  changed: null,
  record: { id: `p${i}`, name, code: `C-${i}`, status }
})
const names = (i: number): string =>
  i % 4 === 3
    ? `${i}. ${String.fromCharCode(65 + (i % 26))}rnala Site ${i}`
    : `${i}.Site ${AREAS[i % 4]} ${i}`
const many = (count: number, status = 'active'): Entry[] =>
  Array.from({ length: count }, (_, i) => project(i, status, names(i)))
const parentOf = (plan: Plan, id: string): string => {
  const at = (key: string | null): string => plan.nodes.find((node) => node.key === key)?.name ?? ''
  const own = plan.nodes.find((node) => node.key === `crm:projects:${id}`)!
  return at(own.parent)
}
const remembered = (plan: Plan): Memory => {
  const spots = new Map(plan.spots.map((spot) => [spot.key, spot]))
  return { placed: () => null, spots: (key) => spots.get(key) ?? null }
}

test('many projects stand by stage, then by area where the name tells it, else by the alphabet', () => {
  const plan = makePlan(
    [
      ...many(80),
      project(900, 'completed', 'One finished site'),
      project(901, 'completed', 'Another one')
    ],
    settings
  )
  assert.equal(parentOf(plan, 'p0'), 'Bandra')
  assert.equal(parentOf(plan, 'p1'), 'Andheri')
  assert.match(parentOf(plan, 'p3'), /^[A-Z]( to [A-Z])?$/)
  assert.equal(parentOf(plan, 'p900'), 'Completed')
  for (const node of plan.nodes) {
    const own = plan.nodes.filter((child) => child.parent === node.key)
    assert.ok(
      !(node.kind === 'group' && own.length === 1 && node.parent !== 'root'),
      `${node.name} holds one thing only`
    )
  }
  assert.equal(plan.nodes.filter((node) => node.key.startsWith('crm:projects:')).length, 82)
})

test('the next night nothing moves by itself: only what is new gets a place and only what changed its stage goes', () => {
  const first = makePlan(many(80), settings)
  const next = many(84).map((entry) =>
    entry.id === 'p0' ? project(0, 'completed', names(0)) : entry
  )
  const second = makePlan(
    [...next, project(950, 'completed', 'Done site')],
    settings,
    remembered(first)
  )
  const moved = first.spots
    .filter((spot) => second.spots.find((entry) => entry.key === spot.key)!.parent !== spot.parent)
    .map((spot) => spot.key)
  assert.deepEqual(moved, ['crm:projects:p0'])
  assert.equal(parentOf(second, 'p0'), 'Completed')
  assert.equal(parentOf(second, 'p81'), 'Andheri')
  assert.match(parentOf(second, 'p83'), /^[A-Z]( to [A-Z])?$/)
  const third = makePlan(
    [...next, project(950, 'completed', 'Done site')],
    settings,
    remembered(second)
  )
  assert.deepEqual(third.nodes, second.nodes)
})

test('a program, a service and a project with one name are one thing with all three records on it', () => {
  const plan = makePlan(
    [
      { type: 'codebases', id: 'c', changed: null, record: { id: 'c', name: '1Cal' } },
      { type: 'services', id: 's', changed: null, record: { id: 's', name: '1cal' } },
      { type: 'services', id: 'f', changed: null, record: { id: 'f', name: 'Feasibility' } },
      project(1, 'active', '1 CAL'),
      {
        type: 'goals',
        id: 'g',
        changed: null,
        record: { id: 'g', title: 'New price page for 1cal', status: 'todo' }
      },
      {
        type: 'goals',
        id: 'h',
        changed: null,
        record: { id: 'h', title: 'Paint the wall', status: 'todo' }
      }
    ],
    {
      ...settings,
      start: [
        ['1Cal', 'Feasibility'],
        ['Teaching', 'Feasibility']
      ]
    }
  )
  const one = plan.nodes.filter((node) => /1 ?cal/i.test(node.name))
  assert.equal(one.length, 1)
  assert.equal(one[0]!.parent, 'crm:services:f')
  assert.ok(plan.nodes.some((node) => node.name === 'Teaching' && node.parent === 'crm:services:f'))
  const on = plan.links.filter((link) => link.node === one[0]!.key).map((link) => link.ref.type)
  assert.deepEqual(on.sort(), ['codebases', 'goals', 'projects', 'services'])
  assert.deepEqual(
    plan.looseTasks.map((task) => task.title),
    ['Paint the wall']
  )
})
