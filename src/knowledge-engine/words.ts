const NUMBER_WORDS: Record<string, string> = Object.fromEntries(
  'zero one two three four five six seven eight nine ten eleven twelve'
    .split(' ')
    .map((word, i) => [word, String(i)])
    .concat([
      ['first', '1'],
      ['second', '2'],
      ['third', '3'],
      ['fourth', '4'],
      ['fifth', '5'],
      ['1st', '1'],
      ['2nd', '2'],
      ['3rd', '3'],
      ['twenty', '20'],
      ['thirty', '30'],
      ['sixty', '60'],
      ['ninety', '90'],
      ['hundred', '100'],
      ['once', '1'],
      ['twice', '2'],
      ['thrice', '3'],
      ['pehli', '1']
    ])
)
const STOP = new Set(
  'time times a an the in on at of for to and or by our we my i me it its is are was were be been am with who whom has have had do does did how what when where which why every each us that this these those so from as you your they their there here about can could should would will shall may might please tell show give ka ki ke ko hai hain se mein me hum mera meri mere hota hoti kya kaun'.split(
    ' '
  )
)
const NEGATIVE = new Set(
  'not no never without none stopped stop longer ended nahi nahin bina नहीं मत'.split(' ')
)

/** The form under which two names count as the same. */
export function nameKey(name: string): string {
  return words(name).join(' ')
}

export function words(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/(\d),(?=\d{2,3}\b)/g, '$1')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((word) => NUMBER_WORDS[word] ?? word)
}

const NUMBER_FORMS = new Map<string, string[]>()
for (const [word, number] of Object.entries(NUMBER_WORDS)) {
  NUMBER_FORMS.set(number, [...(NUMBER_FORMS.get(number) ?? [number]), word])
}
/** "2" is also written "two" and "twice", and the index holds what was written. */
export const numberForms = (word: string): string[] => NUMBER_FORMS.get(word) ?? [word]

export const isStop = (word: string): boolean => STOP.has(word)
export const isNegative = (word: string): boolean => NEGATIVE.has(word)
export const isNumber = (word: string): boolean => /^\d+$/.test(word)
export const content = (text: string): string[] =>
  words(text).filter((word) => !STOP.has(word) && !NEGATIVE.has(word))
/** "Never without" has two, "without" one: only the same number of them means the same. */
export const negatives = (text: string): number =>
  words(text).filter((word) => NEGATIVE.has(word)).length
export const negative = (text: string): boolean => negatives(text) > 0

/** Spelling mistakes and endings count as the same word; numbers never do. */
export function alike(a: string, b: string): boolean {
  if (a === b) {
    return true
  }
  if (isNumber(a) || isNumber(b)) {
    return false
  }
  const short = Math.min(a.length, b.length)
  if (short >= 4 && a.slice(0, Math.max(4, short - 2)) === b.slice(0, Math.max(4, short - 2))) {
    return Math.abs(a.length - b.length) <= 4
  }
  const long = Math.max(a.length, b.length)
  return long >= 4 && 1 - distance(a, b) / long >= 0.7
}

/** Edits between two words, a swap of neighbours counting as one. */
export function distance(a: string, b: string): number {
  let before: number[] = []
  let last = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const now = [i]
    for (let j = 1; j <= b.length; j++) {
      now[j] = Math.min(
        last[j]! + 1,
        now[j - 1]! + 1,
        last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        now[j] = Math.min(now[j]!, before[j - 2]! + 1)
      }
    }
    before = last
    last = now
  }
  return last[b.length]!
}
