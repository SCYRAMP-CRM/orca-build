// Is this message the owner's clear yes to this hold? (D5 of the plan.) The model never says that the
// owner said yes: Orca reads the owner's own newest message in the Assistant chat and decides here,
// by rules that need no model. Pure: the reads of the chat are done by the caller.

/** One message of the Assistant chat, with who sent it as Orca's own record says. */
export type ChatLine = {
  id: string
  at: number
  text: string
  /** The owner typed or spoke it in Orca, at the host's window or a device of their own account, and
   *  it was not a queued message (a queued one has no proven sender). */
  by: 'owner' | 'assistant' | 'other'
}

export type OpenHold = { number: number; at: number; say: string }

export type YesVerdict =
  | { ok: true; messageId: string }
  | { ok: false; reason: YesRefusal; say: string }

export type YesRefusal =
  | 'no_owner_message'
  | 'older_than_question'
  | 'already_used'
  | 'not_a_clear_yes'
  | 'names_other_hold'
  | 'not_about_this_hold'

/** The words that make a yes, in one place. */
export const OWNER_YES_PHRASES = [
  'yes please',
  'yes do it',
  'ok do it',
  'go ahead',
  'do it',
  'approve',
  'haan kar do',
  'haan',
  'yes'
] as const

/** A word anywhere in the message that turns a yes into something else. */
const NEGATION =
  /(?:^|[^a-z])(no|not|don'?t|dont|do not|wait|stop|nahi|nahin|cancel|never|but)(?![a-z])/i

const clean = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d"`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** Starts with, or is, one of the yes phrases, with nothing that negates it. */
export function isClearYes(text: string): boolean {
  const t = clean(text).replace(/^[\s.,!;:-]+|[\s.!;:]+$/g, '')
  if (t.length === 0 || t.length > 200 || NEGATION.test(t)) {
    return false
  }
  return OWNER_YES_PHRASES.some(
    (phrase) =>
      t === phrase ||
      t.startsWith(`${phrase} `) ||
      t.startsWith(`${phrase},`) ||
      t.startsWith(`${phrase}.`) ||
      t.startsWith(`${phrase}!`)
  )
}

/** The hold numbers a message names: "hold 3", "#3", "number 3", "holds 2 and 3". */
export function namedHolds(text: string): number[] {
  const numbers: number[] = []
  for (const match of clean(text).matchAll(
    /(?:hold|holds|number|no\.|#)\s*#?(\d{1,4})(?:\s*(?:and|,|&)\s*#?(\d{1,4}))?/g
  )) {
    for (const group of [match[1], match[2]]) {
      if (group) {
        numbers.push(Number(group))
      }
    }
  }
  return [...new Set(numbers)]
}

const refuse = (reason: YesRefusal, say: string): YesVerdict => ({ ok: false, reason, say })

/** Decides whether the owner said yes to `hold`. `chat` is the Assistant chat, oldest first;
 *  `openHolds` every hold open now; `used` the owner messages already used for a yes. */
export function ownerSaidYes(input: {
  hold: OpenHold
  openHolds: readonly OpenHold[]
  chat: readonly ChatLine[]
  used: ReadonlySet<string>
}): YesVerdict {
  const { hold, openHolds, chat, used } = input
  const ask = `Do you mean hold ${hold.number}, ${hold.say}?`
  const newestOwner = chat.findLast((line) => line.by === 'owner')
  if (!newestOwner) {
    return refuse('no_owner_message', `Orca found no message of yours to go on. ${ask}`)
  }
  if (newestOwner.at <= hold.at) {
    return refuse(
      'older_than_question',
      `Your last message came before hold ${hold.number} was asked. ${ask}`
    )
  }
  if (used.has(newestOwner.id)) {
    return refuse('already_used', `That yes was already used. ${ask}`)
  }
  if (!isClearYes(newestOwner.text)) {
    return refuse('not_a_clear_yes', `Your last message is not a plain yes. ${ask}`)
  }
  const named = namedHolds(newestOwner.text)
  if (named.length > 0) {
    return named.includes(hold.number) && named.length === 1
      ? { ok: true, messageId: newestOwner.id }
      : refuse(
          'names_other_hold',
          `Your message names ${named.length > 1 ? 'more than one hold' : `hold ${named[0]}`}. ${ask}`
        )
  }
  const index = chat.indexOf(newestOwner)
  const before = chat.slice(0, index).findLast((line) => line.by === 'assistant')
  const aboutThis =
    openHolds.length === 1 &&
    before !== undefined &&
    namedHolds(before.text).length === 1 &&
    namedHolds(before.text)[0] === hold.number
  return aboutThis
    ? { ok: true, messageId: newestOwner.id }
    : refuse('not_about_this_hold', `Your yes does not say which hold. ${ask}`)
}
