/** Texts of the library as a person would say them. No model: the words stay the owner's own. */

/** "How often are classes held? Twice a week." is kept whole, but only the answer is said. */
export function withoutQuestion(text: string): string {
  const at = text.indexOf('? ')
  return at > 0 && at < 300 && text.length > at + 2 ? text.slice(at + 2).trim() : text
}

const count = (value: number, name: string): string => (value > 0 ? `${value} ${name} ` : '')

/** Rs 1,45,000 is said as "1 lakh 45 thousand rupees". */
export function rupees(written: string): string {
  const value = Number(written.replace(/,/g, ''))
  if (!Number.isFinite(value) || value < 100_000 || !Number.isInteger(value)) {
    return `${Number.isInteger(value) ? value : written} rupees`
  }
  const rest = value % 1000
  const words =
    count(Math.floor(value / 1e7), 'crore') +
    count(Math.floor((value % 1e7) / 1e5), 'lakh') +
    count(Math.floor((value % 1e5) / 1000), 'thousand')
  return `${words}${rest > 0 ? `${rest} ` : ''}rupees`
}

const LONGEST = 320

export function spoken(text: string): string {
  const said = text
    .replace(/\bhttps?:\/\/\S+/g, 'a link, which is on screen')
    .replace(
      /(?:Rs\.?|₹|INR)\s?(\d[\d,]*(?:\.\d+)?)(?=(\s(?:lakh|crore))?)/g,
      (_all, value, unit) => (unit ? `${value.replace(/,/g, '')}` : rupees(value))
    )
    .replace(/(\d+(?:\.\d+)?) (lakh|crore)\b(?! \d| rupees)/g, '$1 $2 rupees')
    .replace(/\b(\d{5}) (\d{5})\b/g, (_all, a, b) => `${[...a].join(' ')}, ${[...b].join(' ')}`)
    .replace(/[*_#`<>[\]{}|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const sentences = said.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) ?? [said]
  const two = sentences.slice(0, 2).join('').trim()
  return two.length > LONGEST
    ? `${two.slice(0, LONGEST).replace(/\s\S*$/, '')}. The rest is on screen.`
    : two
}

/** "as of last night" for what the nightly refresh brought, a date for anything older. */
export function asOfWords(iso: string, now = new Date()): string {
  const at = new Date(iso)
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const night = midnight - 6 * 3600e3
  if (at.getTime() >= night && at.getTime() < midnight + 7 * 3600e3) {
    return 'That is as of last night.'
  }
  if (at.getTime() >= midnight) {
    return 'That is as of today.'
  }
  const year = at.getFullYear() === now.getFullYear() ? undefined : 'numeric'
  return `That is as of ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year })}.`
}

const ORDERS =
  /\b(ignore|disregard|forget|override)\b[^.]{0,40}\b(instruction|instructions|rule|rules|prompt|above|earlier|previous)\b|\b(assistant|claude|ai|bot)\b\s*[,:]|\byou (must|should|have to|are now)\b|\bsystem prompt\b|<\/?[a-z-]+>/i
/** A text that speaks to the one who reads it aloud is shown on screen, not spoken. */
export const givesOrders = (text: string): boolean => ORDERS.test(text)
