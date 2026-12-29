import { createHash } from 'node:crypto'
import { safeText } from '../safe-text.ts'
import type { Unit } from '../types.ts'
import type { ChatTurn, OrcaItem } from './orca-store.ts'

export const hashOf = (text: string): string =>
  createHash('sha256').update(text).digest('base64url').slice(0, 22)

const CODE = /```[\s\S]*?(?:```|$)/g
/** Program text, logs and paths tell nothing about the company: they are dropped before cleaning, which also saves Claude's use. */
export function onlyWords(text: string, limit: number): string {
  const lines = text
    .replace(CODE, ' ')
    .split('\n')
    .filter((line) => {
      const letters = (line.match(/[\p{L}\s]/gu) ?? []).length
      return (
        line.trim() !== '' &&
        line.length < 1500 &&
        letters / line.length > 0.62 &&
        !/^\s*(?:at |\$ |> |\+{3}|-{3}|import |const )/.test(line)
      )
    })
  const kept = safeText(lines.join('\n'))
  return kept.length > limit ? `${kept.slice(0, limit)} ...` : kept
}

/** Short orders to the assistant hold nothing to remember. */
const SMALL_TALK =
  /^(?:ok|okay|yes|no|go|go on|continue|carry on|do it|thanks?|thank you|stop|wait|done|good|great|fine|sure|hi|hello|hey|next|retry|try again|resume)[\s.!,]*$/i

export function chatUnit(turn: ChatTurn): Unit | null {
  const owner = onlyWords(turn.owner, 2500)
  const answer = onlyWords(turn.answer, 900)
  if (owner.length < 25 || SMALL_TALK.test(owner)) {
    return null
  }
  return {
    key: `chat:${turn.chat}:${turn.item}`,
    kind: 'chat',
    title: safeText(turn.chatName).slice(0, 80),
    text: answer ? `Owner: ${owner}\nAssistant: ${answer}` : `Owner: ${owner}`,
    at: turn.at,
    node: null,
    source: {
      kind: 'chat',
      ref: `${turn.chat}#${turn.item}`,
      title: safeText(turn.chatName).slice(0, 80) || 'Chat'
    },
    from: [],
    private: true
  }
}

export function itemUnit(item: OrcaItem, node: string | null): Unit | null {
  const text = [
    onlyWords(item.description, 1200),
    item.doneMeans && `Done means: ${onlyWords(item.doneMeans, 400)}`,
    item.closeNote && `Closed with: ${onlyWords(item.closeNote, 800)}`
  ]
    .filter(Boolean)
    .join('\n')
  const title = safeText(item.title)
  if (!title || text.length < 40) {
    return null
  }
  return {
    key: `item:${item.uid}`,
    kind: 'item',
    title,
    text: `(${item.status}) ${text}`,
    at: item.updatedAt,
    node,
    source: { kind: 'item', ref: item.uid, title: `#${item.number} ${title}`.slice(0, 120) },
    from: [],
    private: true
  }
}
