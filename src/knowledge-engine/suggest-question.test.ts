import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TestTree } from './engine-test-tree.ts'
import type { Row } from './store.ts'

// All names and figures are made up.
let tree: TestTree
let node: string
let oldFact: string
beforeEach(async () => {
  tree = await new TestTree().scyramp()
  node = tree.ids.Teaching!
  oldFact = (
    await tree.owner('fact.add', { node, text: 'A weekend class costs Rs 4000.', anyway: true })
  ).fact.id
  await tree.owner('access.grant', { who: 'crm:asha', node: tree.ids.Feasibility, right: 'view' })
})
afterEach(() => tree.end())

const ask = (kind: 'chat' | 'file', more: Row = {}) =>
  tree.worker('suggest.add', {
    kind: 'question',
    text: 'Which is right for Teaching: "A weekend class costs Rs 4000." or "A weekend class costs Rs 4500."?',
    why: 'A source says something else than the tree.',
    sure: 0.8,
    nodes: [node],
    payload: {
      node,
      says: [
        { text: 'A weekend class costs Rs 4000.', fact: oldFact },
        {
          text: 'A weekend class costs Rs 4500.',
          source: { kind, ref: 'made-up-ref', title: 'Made-up source', at: '2026-12-20T10:00:00Z' },
          ...more
        }
      ]
    }
  })
const liveTexts = async (who: TestTree['owner']): Promise<string[]> =>
  (await who('node.get', { id: node })).facts.map((fact: Row) => fact.text)

describe('a question the worker asked is answered by the owner', () => {
  it('writes the new sentence with its source and ends the old fact, which points at the new one', async () => {
    const { id } = await ask('file')
    const out = await tree.owner('suggest.decide', { id, accept: true, choose: 1 })
    expect(out.change).toBeGreaterThan(0)
    const page = await tree.owner('node.get', { id: node })
    expect(page.facts.map((fact: Row) => fact.text)).toEqual(['A weekend class costs Rs 4500.'])
    expect(page.facts[0].source).toMatchObject({ kind: 'file', title: 'Made-up source' })
    const ended = await tree.owner('node.get', { id: node, section: 'history' })
    expect(JSON.stringify(ended)).toMatch(/no longer true: A weekend class costs Rs 4000/)
    expect((await tree.owner('suggest.list', {})).suggestions).toEqual([])
    // the same two sentences are not asked again
    expect(await ask('file')).toMatchObject({ id: expect.any(String) })
  })

  it('keeps the tree as it is when the owner says the tree is right, and does not ask again', async () => {
    const { id } = await ask('file')
    await tree.owner('suggest.decide', { id, accept: true, choose: 0 })
    expect(await liveTexts(tree.owner)).toEqual(['A weekend class costs Rs 4000.'])
    expect(await ask('file')).toEqual({ id: null, refusedBefore: true })
  })

  it('writes what a chat said as a private fact: a person with a view right never sees it', async () => {
    const { id } = await ask('chat')
    await tree.owner('suggest.decide', { id, accept: true, choose: 1 })
    expect(await liveTexts(tree.owner)).toEqual(['A weekend class costs Rs 4500.'])
    const asha = tree.person('asha')
    expect(await liveTexts(asha)).toEqual([])
    expect(JSON.stringify(await asha('search', { q: '4500', typing: false }))).not.toMatch(/4500/)
    expect(JSON.stringify(await tree.owner('search', { q: '4500', typing: false }))).toMatch(/4500/)
  })

  it('also keeps it private when the worker said so for another kind of source', async () => {
    const { id } = await ask('file', { private: true })
    await tree.owner('suggest.decide', { id, accept: true, choose: 1 })
    expect(await liveTexts(tree.person('asha'))).toEqual([])
  })

  it('needs a choice, and a refusal writes nothing', async () => {
    const { id } = await ask('file')
    for (const choose of [undefined, 2, -1, '1']) {
      await expect(
        tree.owner('suggest.decide', { id, accept: true, choose })
      ).rejects.toMatchObject({ code: 'bad_request' })
    }
    expect((await tree.owner('suggest.list', {})).suggestions).toHaveLength(1)
    await tree.owner('suggest.decide', { id, accept: false })
    expect(await liveTexts(tree.owner)).toEqual(['A weekend class costs Rs 4000.'])
  })

  it('still writes the new sentence when the old fact was changed since', async () => {
    const { id } = await ask('file')
    await tree.owner('fact.end', { id: oldFact })
    await tree.owner('suggest.decide', { id, accept: true, choose: 1 })
    expect(await liveTexts(tree.owner)).toEqual(['A weekend class costs Rs 4500.'])
  })

  it('is the owner’s alone, and a person cannot answer it', async () => {
    const { id } = await ask('file')
    await expect(
      tree.person('asha')('suggest.decide', { id, accept: true, choose: 1 })
    ).rejects.toMatchObject({ code: 'forbidden' })
  })
})
