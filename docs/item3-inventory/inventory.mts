import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const [source, destination] = process.argv.slice(2)
if (!source || !destination) throw new Error('Pass source index.ts and destination JSON')
const { COMMAND_SPECS } = await import(pathToFileURL(source).href)
const rows = COMMAND_SPECS.map((spec: any) => ({
  path: spec.path.join(' '),
  aliases: spec.aliases?.map((alias: string[]) => alias.join(' ')) ?? [],
  flags: spec.allowedFlags,
  repeatable: spec.repeatableFlags ?? [],
  boolean: spec.booleanFlags ?? [],
  value: spec.valueFlags ?? [],
  positional: spec.positionalArgs ?? [],
  hidden: spec.hidden === true,
  destructive: spec.destructive === true
}))
writeFileSync(destination, JSON.stringify(rows, null, 2) + '\n')
console.log(JSON.stringify({ commands: rows.length, visible: rows.filter((row) => !row.hidden).length, destination }))
