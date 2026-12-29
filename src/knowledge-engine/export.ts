import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { Caller, Core } from './core.ts'
import { factsOf } from './facts.ts'
import type { View } from './view.ts'

const TABLES =
  'meta change node node_was other_name went_along structure current place edge fact made_from attach blob access entry entry_change source_state saved version suggestion notice question use_log'.split(
    ' '
  )
const DEEPEST_HEADING = 6

/** Everything in plain files: the tree to read in Markdown, every table as one JSON object a line. */
export async function exportAll(core: Core, caller: Caller) {
  core.ownerOnly(caller)
  const name = new Date().toISOString().replace(/[:.]/g, '-')
  const folder = join(core.folder, 'export', name)
  const part = `${folder}.part`
  await rm(part, { recursive: true, force: true })
  await mkdir(join(part, 'json'), { recursive: true })
  await mkdir(join(part, 'markdown'), { recursive: true })
  let files = 0
  for (const table of TABLES) {
    const rows = core.store.db.prepare(`select * from ${table}`).iterate()
    const lines = Readable.from(jsonLines(rows as Iterable<unknown>))
    await pipeline(lines, createWriteStream(join(part, 'json', `${table}.jsonl`)))
    files++
  }
  for (const structure of core.memory.structures.values()) {
    if (structure.id !== 0 && structure.owner !== caller.who) {
      continue
    }
    const view = core.view(caller, structure)
    for (const top of view.kids.get(0) ?? []) {
      const text = [...branchLines(core, caller, view, top, 1)].join('\n')
      const title = `${safe(structure.name)} - ${safe(core.memory.nodes.get(top)!.name)} (${top}).md`
      await writeFile(join(part, 'markdown', title), `${text}\n`)
      files++
    }
  }
  const about =
    'markdown: every tree, one file for each node at the start.\njson: every table, one object a line.\nThe attached files are in ..\\..\\files, named by their SHA-256; json\\attach.jsonl says which is which.\n'
  await writeFile(join(part, 'README.txt'), about)
  await rename(part, folder)
  return { folder, files: files + 1 }
}

function* jsonLines(rows: Iterable<unknown>): Generator<string> {
  for (const row of rows) {
    yield `${JSON.stringify(row)}\n`
  }
}

const safe = (name: string): string =>
  name
    .replace(/[^\p{L}\p{N} _-]+/gu, ' ')
    .trim()
    .slice(0, 60)

function* branchLines(
  core: Core,
  caller: Caller,
  view: View,
  id: number,
  depth: number
): Generator<string> {
  const node = core.memory.nodes.get(id)!
  const step = view.spots.get(id)!.rel === 'step' ? ' (step)' : ''
  yield depth <= DEEPEST_HEADING
    ? `${'#'.repeat(depth)} ${node.name}${step}`
    : `${'  '.repeat(depth - DEEPEST_HEADING)}- **${node.name}**${step}`
  const { note } = core.store.get('select note from node where id=?', id)!
  if (note) {
    yield `\n${note}\n`
  }
  for (const fact of factsOf(core, caller, id, true)) {
    const until = fact.until ? `, until ${fact.until.slice(0, 10)}` : ''
    const from = [fact.source.kind, fact.source.title].filter(Boolean).join(' ')
    yield `- ${fact.text} _(${from}, from ${fact.from.slice(0, 10)}${until})_`
  }
  for (const row of core.store.all(
    'select title, ref_kind, url, hash from attach where node=? and until_n is null',
    id
  )) {
    yield `- [${row.title}](${row.url ?? (row.hash ? `../../../files/${row.hash.slice(0, 2)}/${row.hash}` : row.ref_kind)})`
  }
  yield ''
  for (const kid of view.kids.get(id) ?? []) {
    yield* branchLines(core, caller, view, kid, depth + 1)
  }
}
