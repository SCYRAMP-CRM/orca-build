import type { ReactNode } from 'react'
import { Link } from './nav'
import { ExternalLinkIcon, MailIcon, type LucideIcon } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'

// section and a list of facts.

const isWeb = (u: string) => /^https?:\/\//i.test(u)

export function Url({
  url,
  hidden,
  label
}: {
  url: string | null
  hidden: boolean
  label?: string
}) {
  const t = useTranslate()
  if (hidden)
    return (
      <span className="text-body italic">
        {t('auto.web.accounts.modal.parts.d065f0789e', 'Hidden: it looked like a secret.')}
      </span>
    )
  if (!url) return <span className="text-body">—</span>
  if (!isWeb(url)) return <span className="[overflow-wrap:anywhere]">{url}</span>
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer noopener"
      className="inline-flex max-w-full items-center gap-1 text-ink underline underline-offset-2 [overflow-wrap:anywhere]"
    >
      <span>{label ?? url}</span>
      <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0" />
      <span className="sr-only">
        {' '}
        {t('auto.web.accounts.modal.parts.5fba20c5ac', '(opens in a new tab)')}
      </span>
    </a>
  )
}

export function EmailLink({ id, address }: { id: string | null; address: string | null }) {
  const t = useTranslate()
  if (!address) return null
  if (!id)
    return (
      <span className="inline-flex items-center gap-1.5 text-body">
        <MailIcon aria-hidden className="size-3.5 shrink-0" />
        {address}
      </span>
    )
  return (
    <Link
      to={`/accounts?row=${encodeURIComponent(id)}`}
      data-email-link
      className="inline-flex max-w-full items-center gap-1.5 text-ink underline underline-offset-2 [overflow-wrap:anywhere] pointer-coarse:min-h-11"
    >
      <MailIcon aria-hidden className="size-3.5 shrink-0" />
      {address}
      <span className="sr-only">
        {' '}
        {t('auto.web.accounts.modal.parts.d24eb88db6', '(shows it on the Email tab)')}
      </span>
    </Link>
  )
}

export function Section({
  id,
  title,
  icon: Icon,
  children
}: {
  id: string
  title: string
  icon: LucideIcon
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="border-t border-hairline pt-4">
      <h3 id={id} className="flex items-center gap-2 text-title-sm text-ink">
        <Icon aria-hidden className="size-4 shrink-0 text-body" />
        {title}
      </h3>
      <div className="mt-2">{children}</div>
    </section>
  )
}

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[10rem_1fr]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-caption text-body sm:pt-0.5">{k}</dt>
          <dd className="min-w-0 text-body-sm text-body-strong [overflow-wrap:anywhere]">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
