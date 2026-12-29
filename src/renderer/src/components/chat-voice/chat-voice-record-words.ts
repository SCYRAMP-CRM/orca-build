// Words of the live record (chat-voice-record.ts): what an entry says, how a step is named, how a text is told apart.
import type { AgentJournalRenderItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'

export type VoiceRecordEntry = {
  id: string
  /** Changes when the text does; a text only shortened later keeps it. */
  rev: string
  who: 'owner' | 'you' | 'mail' | 'step' | 'steps' | 'note'
  text: string
  /** observedAt, ms. */
  at: number
  short?: true
  /** An answer still being written. */
  open?: true
  spoken?: true
}

export type VoiceRecordView = { entries: VoiceRecordEntry[]; older: number; more: boolean }

export const WHOLE_CHARS = 48_000
export const SHORT_CHARS = 16_000
export const SHORT_TEXT = 240
export const OPEN_CLIP = 600
export const RUNNING_STEPS = 30
export const WORK_CHARS = 12_000
export const FILES_NAMED = 8

/** Two 32-bit hashes of the whole text: its identity, never shown. */
export function digestOf(text: string): string {
  let a = 0x811c9dc5
  let b = 0x01000193
  for (let i = 0; i < text.length; i += 1) {
    const unit = text.charCodeAt(i)
    a = Math.imul(a ^ unit, 0x01000193)
    b = Math.imul(b + unit, 0x85ebca6b) ^ (b >>> 13)
  }
  return `${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}${text.length.toString(16)}`
}

export const baseName = (path: string): string => path.split(/[\\/]/).findLast(Boolean) ?? 'a file'
export const oneLine = (text: string, max: number): string => {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

export function messageTextOf(item: AgentJournalRenderItem): string {
  const { body } = item
  if (body.kind !== 'message') {
    return ''
  }
  return body.blocks
    .map((block) => (block.type === 'text' ? block.text : ''))
    .filter(Boolean)
    .join('\n')
    .trim()
}

export const input = (item: AgentJournalRenderItem): Record<string, unknown> =>
  item.body.kind === 'tool-call' && item.body.input && typeof item.body.input === 'object'
    ? (item.body.input as Record<string, unknown>)
    : {}
export const field = (item: AgentJournalRenderItem, ...names: string[]): string => {
  const given = input(item)
  const name = names.find((key) => typeof given[key] === 'string' && given[key])
  return name ? String(given[name]) : ''
}

/** The files a step changed, by plain name. */
export function changedFiles(item: AgentJournalRenderItem): string[] {
  if (item.body.kind === 'diff') {
    return (item.body.paths?.length ? item.body.paths : [item.body.path]).map(baseName)
  }
  if (
    item.body.kind === 'tool-call' &&
    /^(edit|write|multiedit|notebookedit)$/i.test(item.body.name)
  ) {
    const path = field(item, 'file_path', 'path', 'notebook_path')
    return path ? [baseName(path)] : []
  }
  return []
}

/** The file a step read, by plain name. */
export function readFile(item: AgentJournalRenderItem): string {
  return item.body.kind === 'tool-call' && /^read$/i.test(item.body.name)
    ? baseName(field(item, 'file_path', 'path'))
    : ''
}

/** What a finished turn did, in a line: how many steps, which files it changed and read. */
export function workSummary(steps: AgentJournalRenderItem[]): string {
  const changed = [...new Set(steps.flatMap(changedFiles))]
  const read = [...new Set(steps.map(readFile).filter(Boolean))]
  const names = (list: string[], max: number): string =>
    `${list.slice(0, max).join(', ')}${list.length > max ? ', …' : ''}`
  return `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}${changed.length ? `; files changed: ${names(changed, FILES_NAMED)}` : ''}${read.length ? `; files read: ${names(read, 5)}` : ''}`
}

/** A few words on one step: file names only, no paths and no command text. */
export function stepWords(item: AgentJournalRenderItem): string {
  const { body } = item
  if (body.kind === 'diff') {
    return `changed ${changedFiles(item).join(', ')}`
  }
  if (body.kind !== 'tool-call') {
    return ''
  }
  const described = field(item, 'description')
  const file = field(item, 'file_path', 'path', 'notebook_path')
  let words = described ? oneLine(described, 160) : `used ${body.name}`
  if (!described) {
    if (/^read$/i.test(body.name)) {
      words = `read ${baseName(file)}`
    } else if (changedFiles(item).length > 0) {
      words = `changed ${changedFiles(item).join(', ')}`
    } else if (/^(grep|glob)$/i.test(body.name)) {
      words = `searched for ${oneLine(field(item, 'pattern', 'query'), 80)}`
    } else if (/^web/i.test(body.name)) {
      words = /search/i.test(body.name)
        ? `searched for ${oneLine(field(item, 'query'), 80)}`
        : 'read a web page'
    } else if (/^(task|agent)$/i.test(body.name)) {
      words = `helper: ${oneLine(field(item, 'subagent_type'), 60) || 'a task'}`
    } else if (/^(bash|powershell|shell)$/i.test(body.name)) {
      words = 'ran a command'
    }
  }
  return `${words}${body.state === 'running' ? ', still running' : body.state === 'failed' ? ', failed' : ''}`
}

export const order = (a: AgentJournalRenderItem, b: AgentJournalRenderItem): number =>
  a.sequence - b.sequence || (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0)

export const isStep = (item: AgentJournalRenderItem): boolean =>
  item.body.kind === 'tool-call' || item.body.kind === 'diff'

export function weigh(item: AgentJournalRenderItem): number {
  const body = item.body
  return body.kind === 'message'
    ? messageTextOf(item).length
    : body.kind === 'tool-call'
      ? (body.output?.head.length ?? 0) + 200
      : 200
}
