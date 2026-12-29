/** "28 Dec 2026", or "28 Dec" within this year. */
export function shortDate(iso: string | null, locale: string): string {
  if (!iso) {
    return ''
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  const thisYear = date.getFullYear() === new Date().getFullYear()
  return new Intl.DateTimeFormat(locale.startsWith('en') ? 'en-GB' : locale, {
    day: 'numeric',
    month: 'short',
    ...(thisYear ? {} : { year: 'numeric' })
  }).format(date)
}

export function dateAndTime(iso: string | null, locale: string): string {
  if (!iso) {
    return ''
  }
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? ''
    : `${shortDate(iso, locale)}, ${new Intl.DateTimeFormat(
        locale.startsWith('en') ? 'en-GB' : locale,
        {
          hour: '2-digit',
          minute: '2-digit'
        }
      ).format(date)}`
}
