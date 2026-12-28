import { readFileSync, statSync } from 'node:fs'

// The Files page's top level: a short JSON list kept on this computer (files-mapping.json next to files-page.json).
//   [ { "name": "Projects", "source": "crm-projects" } ]
// A source is what fills a folder. To add one, add it to KNOWN_SOURCES and give files-routes.mjs the code for it.
// Without the file the list is just Projects. The file is checked every time it is read, and a bad entry is reported
// in plain words: the page shows them.

export const MAX_MAPPING_BYTES = 64 * 1024
export const MAX_MOUNTS = 50
// Every source and the extra keys an entry of it may carry (besides name and source). Today none do.
export const KNOWN_SOURCES = {
  'crm-projects': { keys: [], what: 'the CRM projects the signed-in person may see' }
}

const BAD_NAME_CHARACTERS = /[\\/:*?"<>|]/u
const hasControl = (text) =>
  Array.from(text).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
const sourceList = () => Object.keys(KNOWN_SOURCES).join(', ')

function describeJsonError(text, error) {
  const message = error instanceof Error ? error.message : String(error)
  let line
  let column
  const lc = /line (\d+) column (\d+)/i.exec(message)
  const pos = /position (\d+)/i.exec(message)
  if (lc) {
    line = Number(lc[1])
    column = Number(lc[2])
  } else if (pos) {
    const before = text.slice(0, Number(pos[1]))
    line = before.split('\n').length
    column = Number(pos[1]) - before.lastIndexOf('\n')
  }
  const where = line ? ` near line ${line}, column ${column}` : ''
  return `The file is not valid JSON${where}. Check for a missing comma, quote or bracket.`
}

/** Checks the text of a mapping file. Never throws. `mounts` are the good entries; `problems` explain every bad one. */
export function parseMapping(raw) {
  const text = String(raw ?? '').replace(/^\uFEFF/u, '')
  if (!text.trim()) {
    return {
      mounts: [],
      problems: [
        {
          entry: 0,
          message:
            'The file is empty. It should hold a list, for example [ { "name": "Projects", "source": "crm-projects" } ].'
        }
      ]
    }
  }
  let data
  try {
    data = JSON.parse(text)
  } catch (error) {
    return { mounts: [], problems: [{ entry: 0, message: describeJsonError(text, error) }] }
  }
  if (!Array.isArray(data)) {
    return {
      mounts: [],
      problems: [
        {
          entry: 0,
          message: 'The file must be a list of folders: it should start with [ and end with ].'
        }
      ]
    }
  }
  const mounts = []
  const problems = []
  const seen = new Set()
  data.forEach((item, index) => {
    const entry = index + 1
    const bad = (message, name) => problems.push({ entry, ...(name ? { name } : {}), message })
    if (entry > MAX_MOUNTS) {
      if (entry === MAX_MOUNTS + 1) {
        problems.push({ entry, message: `Only the first ${MAX_MOUNTS} entries are used.` })
      }
      return
    }
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      bad('Each entry must be an object like { "name": "Projects", "source": "crm-projects" }.')
      return
    }
    const given = typeof item.name === 'string' ? item.name.trim() : ''
    if (typeof item.name !== 'string' || !given) {
      bad('"name" is missing. It is the folder name shown on the page, for example "Projects".')
      return
    }
    if (
      given.length > 64 ||
      given === '.' ||
      given === '..' ||
      BAD_NAME_CHARACTERS.test(given) ||
      hasControl(given)
    ) {
      bad(
        'This name cannot be used. Use 1 to 64 characters, without / \\ : * ? " < > | or control characters.',
        given.slice(0, 64)
      )
      return
    }
    if (typeof item.source !== 'string' || !item.source) {
      bad(
        `"source" is missing. It says what fills the folder. Known sources: ${sourceList()}.`,
        given
      )
      return
    }
    const source = KNOWN_SOURCES[item.source]
    if (!Object.hasOwn(KNOWN_SOURCES, item.source) || !source) {
      bad(
        `The source "${item.source.slice(0, 40)}" is not known here. Known sources: ${sourceList()}.`,
        given
      )
      return
    }
    const extra = Object.keys(item).filter(
      (key) => key !== 'name' && key !== 'source' && !source.keys.includes(key)
    )
    if (extra.length) {
      bad(
        `"${extra[0].slice(0, 40)}" is not a setting of the source "${item.source}". Remove it${
          source.keys.length
            ? ` (it takes: ${source.keys.join(', ')})`
            : ' (it takes only name and source)'
        }.`,
        given
      )
      return
    }
    const key = given.toLocaleLowerCase('en')
    if (seen.has(key)) {
      bad('Another entry already uses this name (capital letters do not make a difference).', given)
      return
    }
    seen.add(key)
    mounts.push({ name: given, source: item.source })
  })
  return { mounts, problems }
}

export const DEFAULT_MOUNTS = [{ name: 'Projects', source: 'crm-projects' }]
const defaults = () => ({
  state: 'default',
  mounts: DEFAULT_MOUNTS.map((m) => ({ ...m })),
  problems: []
})

/** Reads the mapping file when asked, parsing again only when the file changed. No file means the default list. */
export function createMappingReader(file) {
  let cache = null
  return function read() {
    if (!file) {
      return defaults()
    }
    let info
    try {
      info = statSync(file)
    } catch (error) {
      cache = null
      return error?.code === 'ENOENT'
        ? defaults()
        : {
            state: 'unreadable',
            mounts: [],
            problems: [{ entry: 0, message: 'The mapping file cannot be read.' }]
          }
    }
    if (!info.isFile()) {
      return {
        state: 'unreadable',
        mounts: [],
        problems: [{ entry: 0, message: 'The mapping path is not a file.' }]
      }
    }
    if (info.size > MAX_MAPPING_BYTES) {
      return {
        state: 'invalid',
        mounts: [],
        problems: [
          {
            entry: 0,
            message: `The file is larger than ${MAX_MAPPING_BYTES / 1024} KB. It should be a short list.`
          }
        ]
      }
    }
    const stamp = `${info.mtimeMs}:${info.size}`
    if (cache?.stamp === stamp) {
      return cache.result
    }
    let result
    try {
      const parsed = parseMapping(readFileSync(file, 'utf8'))
      result = {
        state: parsed.problems.length && !parsed.mounts.length ? 'invalid' : 'ok',
        ...parsed
      }
    } catch {
      result = {
        state: 'unreadable',
        mounts: [],
        problems: [{ entry: 0, message: 'The mapping file cannot be read.' }]
      }
    }
    cache = { stamp, result }
    return result
  }
}
