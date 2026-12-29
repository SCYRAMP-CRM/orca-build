// What the voice is given of the record: whole messages newest first, then beginnings, the rest counted (item 357 part 2).
import {
  SHORT_CHARS,
  SHORT_TEXT,
  WHOLE_CHARS,
  WORK_CHARS,
  type VoiceRecordEntry,
  type VoiceRecordView
} from './chat-voice-record-words'

/** What the voice is given: whole messages newest first until WHOLE_CHARS, then beginnings until SHORT_CHARS more; the rest is counted. */
export function fitToBudget(rows: VoiceRecordEntry[], unloaded: boolean): VoiceRecordView {
  const kept = new Set<number>()
  const shortened = new Set<number>()
  let used = 0
  let older = 0
  let oldest = rows.length
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i]
    if (row.who !== 'owner' && row.who !== 'you' && row.who !== 'mail') {
      continue
    }
    if (used < WHOLE_CHARS) {
      used += row.text.length
      kept.add(i)
      oldest = i
    } else if (used < WHOLE_CHARS + SHORT_CHARS) {
      used += Math.min(row.text.length, SHORT_TEXT)
      shortened.add(i)
      oldest = i
    } else {
      older += 1
    }
  }
  // Steps and notes come after the messages in worth: only those newer than the oldest message given, newest first, within WORK_CHARS.
  let work = 0
  for (let i = rows.length - 1; i >= oldest; i -= 1) {
    const row = rows[i]
    if (row.who === 'step' || row.who === 'steps' || row.who === 'note') {
      work += row.text.length
      if (work <= WORK_CHARS || row.who === 'step') {
        kept.add(i)
      }
    }
  }
  const entries = rows.flatMap((row, i) => {
    if (shortened.has(i)) {
      return [
        {
          ...row,
          text: row.text.length > SHORT_TEXT ? `${row.text.slice(0, SHORT_TEXT)}…` : row.text,
          ...(row.text.length > SHORT_TEXT ? { short: true as const } : {})
        }
      ]
    }
    return kept.has(i) ? [row] : []
  })
  return { entries, older, more: unloaded }
}
