import { REMOVED } from './clean.ts'
import { isNumber, isStop, words } from './words.ts'

/** Words that ask for the same thing, in English and in Hindi written with English letters. */
const PRICE = 'budget price prices cost costs fee fees charge charges charged'
const LINES = [
  PRICE,
  'take takes charge charges charged',
  'pay pays paid charge charges charged',
  'rent kiraya bhada',
  'rent pay pays paid',
  'size area big large bada square feet',
  'phone mobile telephone',
  'number mobile',
  'people persons employees staff workers log',
  'percent percentage',
  'lead leads leading heading heads head runs run incharge manager manages boss handle handles handling',
  'teach teaches teacher teaching trainer padhata padhati',
  'client owner owns customer',
  'finished finish completed complete ready done end ends ban jayega khatam',
  'open opens opening hours timings timing khulta khulti khula',
  'supply supplies supplied sell sells',
  'advance upfront',
  'try tried trial',
  'maximum max most',
  'pupils pupil students student children',
  'houses house homes',
  'use uses used using karte',
  'company business firm',
  'leave leaves chutti',
  'salary salaries wages pagaar tankha',
  'renewed renew renewal',
  'joined join joining start started',
  'office sit sits sitting'
].map((line) => line.split(' '))
const GROUPS = LINES.map((line) => line.map(stem))
const GROUP_WORDS = LINES.flat()

/** Words that shape the question and say nothing about what is asked. */
const EMPTY = new Set(
  'often per fit fits karte much many long quickly fast soon happening place all also any now today currently get gets getting got giving give given want need know say says said tell exactly actually really please okay ok so well hey hello sir ji na yaar bhai milti milta kitna kitni kitne kab kahan kaunsa kaunsi kis kaise karti karta karna hoti hota liye tak kaam use uses using year saal month mahine week hafte day days din baar baje someone anybody people person each every one ek only good hoga hogi honge hote kindly until till from having system kind type sort city town aata aati aate jata jati jate hua hui hue rahta rahti chahiye which name called located based happen happens our ours own does doing speak talk'
    .split(' ')
    .map(stem)
)

const PRICES = new Set(`${PRICE} rent kiraya bhada`.split(' ').map(stem))
const ASK_WORDS = new Set(GROUPS.flat())
/** "Leeds" for "leads": a word of the rules, heard under another spelling. */
export const askWordHeard = (word: string): string | undefined =>
  GROUP_WORDS.find((one) => one.length >= 4 && heardAs(one) === heardAs(word))
/** A word the rules know; it is never taken for a misheard name. */
export const isAskWord = (word: string): boolean =>
  ASK_WORDS.has(stem(word)) || EMPTY.has(stem(word))

export type Want =
  | 'size'
  | 'phone'
  | 'place'
  | 'money'
  | 'number'
  | 'span'
  | 'often'
  | 'date'
  | 'person'
  | 'why'
  | null
const WANTS: [RegExp, Want][] = [
  [/\b(why|how come|kyun|kyon)\b/i, 'why'],
  [/\b(how often|how many times|kitni baar)\b/i, 'often'],
  [
    /\b(how long|how quickly|how soon|how fast|(how many|kitne) (days|weeks|months|years|din|hafte))\b/i,
    'span'
  ],
  [/\b((phone|mobile|telephone)( number)?|number of \p{Lu}|'s number)/u, 'phone'],
  [
    /\b(when|kab|(which|what)( all)? (days?|date|month|year)|(what|kitne) (time|baje|date)|by when)\b/i,
    'date'
  ],
  [/\b(where|kahan|which (city|town|floor|place))\b/i, 'place'],
  [/\b(who|whom|whose|kaun|kisne|kiska)\b/i, 'person'],
  [/\b(how (big|large)|(size|area) of|kitna bada)\b/i, 'size'],
  [/\b(how many|kitn[aei])\b/i, 'number'],
  [/\b(how much|what (do|did) (we|you) pay|price|cost|fees?|charge)\b/i, 'money']
]
export function wantOf(q: string): Want {
  const want = WANTS.find(([asks]) => asks.test(q))?.[1] ?? null
  const price =
    (want === null || want === 'number') && words(q).some((word) => PRICES.has(stem(word)))
  return price ? 'money' : want
}

const MONTH =
  'jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?'
const DATE = new RegExp(
  `\\b(${MONTH}|(mon|tues|wednes|thurs|fri|satur|sun)day|(19|20)\\d\\d|\\d{1,2} ?(am|pm)|working day|within)\\b`,
  'i'
)
const AMOUNT =
  /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|half|no|none|free)\b/i

const MONEY =
  /₹|\bRs\b|\bINR\b|\b(rupees?|lakh|crore|percent|(is|are|was) free|(month|months) of (rent|salary))\b|%/i
const PLACE = new RegExp(
  `\\b(in|on|at|near|behind|opposite|beside)\\b(?! (\\d|${MONTH}|(mon|tues|wednes|thurs|fri|satur|sun)day))`,
  'i'
)

/** An answer must have the form that was asked for: a day for "when", a name for "who". */
export function hasForm(want: Want, answer: string, asked: string[]): boolean {
  if (answer.includes(REMOVED)) {
    return false
  }
  switch (want) {
    case 'why':
      return /\b(because|since|due to|reason)\b/i.test(answer)
    case 'often':
      return /\b(once|twice|times|every|daily|weekly|monthly|yearly)\b/i.test(answer)
    case 'span':
      return /\b(minute|hour|day|week|month|year)s?\b/i.test(answer) && AMOUNT.test(answer)
    case 'date':
      return DATE.test(answer)
    case 'phone':
      return /\d{5}/.test(answer)
    case 'place':
      return PLACE.test(oneWay(answer))
    case 'money':
      return MONEY.test(answer)
    case 'size':
    case 'number':
      return AMOUNT.test(answer)
    case 'person':
      return namesIn(answer).some((name) => words(name).some((word) => !asked.includes(stem(word))))
    default:
      return true
  }
}

const NOT_NAMES = new RegExp(`^(${MONTH}|(mon|tues|wednes|thurs|fri|satur|sun)day|rs|inr)$`, 'i')
/** A line with an amount in it is about what is paid, also without that word. */
export const isAboutMoney = (text: string): boolean => MONEY.test(text)

/** Names of people and firms: two words with capitals, or one that does not merely begin the sentence. */
const namesIn = (text: string): string[] =>
  [
    ...(text.match(/\p{Lu}\p{L}+(?: (?:and )?\p{Lu}\p{L}+)+/gu) ?? []),
    ...[...text.matchAll(/(?<=[^.!?\s] )\p{Lu}\p{L}{2,}/gu)].map((hit) => hit[0])
  ].filter((name) => !NOT_NAMES.test(name) && !/^(The|A|An|Our|We) \S+$/.test(name))

const UNITS =
  /^(minutes?|hours?|days?|weeks?|months?|years?|times|din|hafte|mahine|saal|baar|baje)$/
/** "How many trainers": what is counted must stand in the answer itself. */
export function countedIn(q: string): AskedWord | null {
  const word =
    /\b(?:how many|kitn[aei])\s+(?:of (?:our|the)\s+)?(?:paying |working |paid |more )?([\p{L}]+)/iu
      .exec(q)?.[1]
      ?.toLowerCase()
  const root = word ? stem(word) : ''
  return !word || isStop(word) || UNITS.test(word)
    ? null
    : { word: root, also: GROUPS.filter((g) => g.includes(root)).flat() }
}

const PERIOD = /\b(day|week|month|year|quarter)(?:ly|s)?\b/i
/** A price for a month does not answer what a year costs. */
export function samePeriod(want: Want, q: string, answer: string): boolean {
  const [asked, given] = [PERIOD.exec(q)?.[1], PERIOD.exec(answer)?.[1]]
  return want !== 'money' || !asked || !given || asked.toLowerCase() === given.toLowerCase()
}

/** One form for "fee" and "fees", "charge" and "charged". Numbers and short words stay. */
export function stem(word: string): string {
  if (word.length < 5 || isNumber(word)) {
    return word.length === 4 && word.endsWith('s') && !word.endsWith('ss')
      ? word.slice(0, -1)
      : word
  }
  return word
    .replace(/([a-z]{4})al$/, '$1')
    .replace(/ies$/, 'y')
    .replace(/(sses|shes|ches|xes)$/, (end) => end.slice(0, -2))
    .replace(/([^s])s$/, '$1')
    .replace(/([a-z]{3})(ing|ed)$/, '$1')
    .replace(/([bdfgmnprt])\1$/, '$1')
    .replace(/([a-z]{3})e$/, '$1')
}

export type AskedWord = { word: string; also: string[] }

/** What a question is about, word by word; `also` are the other words that mean the same. `whole` words keep their ending. */
export function askedWords(
  list: string[],
  whole: (word: string) => boolean = () => false
): AskedWord[] {
  const out = new Map<string, AskedWord>()
  for (const word of list) {
    const root = whole(word) ? word : stem(word)
    if (/^\D$/.test(word)) {
      continue
    }
    if (!isStop(word) && !EMPTY.has(root) && !out.has(root)) {
      out.set(root, { word: root, also: GROUPS.filter((g) => g.includes(root)).flat() })
    }
  }
  return [...out.values()]
}

/** Spelling that is heard the same, for comparing a misheard word with a known one. */
export const heardAs = (word: string): string =>
  word
    .replace(/oo|ou/g, 'u')
    .replace(/oa/g, 'o')
    .replace(/ee|ea|ie|y/g, 'i')
    .replace(/ph/g, 'f')
    .replace(/c(?=[ei])/g, 's')
    .replace(/c|q/g, 'k')
    .replace(/(.)\1+/g, '$1')

/** How a word sounds: one key for "Kochi" and "coachy", "salaries" and "celeries". */
export function sound(word: string): string {
  const code = word
    .replace(/ph/g, 'f')
    .replace(/(c)(?=[eiy])/g, 's')
    .replace(/s?ch|ck|[cqk]h?/g, 'k')
    .replace(/[wv]h?/g, 'v')
    .replace(/z/g, 's')
    .replace(/([bdgtpj])h/g, '$1')
    .replace(/[^aeiouyh\d]/g, (letter) => letter.toUpperCase())
  const first = /^[aeiouyh]/.test(code) ? 'a' : ''
  return first + code.replace(/[^A-Z\d]/g, '').replace(/(.)\1+/g, '$1')
}

/** "In charge" is one thing, and is also written as one word. */
export const oneWay = (text: string): string =>
  text
    .replace(/\bin[- ]charge\b|\blook(s|ing)? after\b/gi, 'incharge')
    .replace(/\b(maximum|max) number of\b/gi, 'maximum')
export const rootsOf = (text: string): Set<string> => new Set(words(oneWay(text)).map(stem))
