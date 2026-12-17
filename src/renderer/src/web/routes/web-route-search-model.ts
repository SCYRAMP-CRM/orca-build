import { HomeIcon, MessagesSquareIcon, TerminalSquareIcon, type LucideIcon } from 'lucide-react'
import type { Translate } from '@/i18n/use-translate'
import { WEB_ROUTES, type WebRoute } from './web-route'

type PageDetails = { label: string; hint: string; icon: LucideIcon }
export type WebRouteChoice = PageDetails & { route: WebRoute }

export function webRouteChoices(t: Translate): WebRouteChoice[] {
  const details: Record<WebRoute, PageDetails> = {
    home: {
      label: t('web.routes.home', 'Home'),
      hint: t('web.routes.startPage', 'Start page'),
      icon: HomeIcon
    },
    orca: {
      label: t('web.routes.orca', 'Orca'),
      hint: t('web.routes.orcaHint', 'Projects, terminals and agents'),
      icon: TerminalSquareIcon
    },
    chats: {
      label: t('web.routes.chats', 'All chats'),
      hint: t('web.routes.chatsHint', 'Chat names from all your computers'),
      icon: MessagesSquareIcon
    }
  }
  return WEB_ROUTES.map((route) => ({ route, ...details[route] }))
}

const fold = (value: string): string => value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
const WORD_BREAKS = /[\s\-_/.:()]+/

/** Ranks a choice like the Shubham Agentic search: whole name, name start, word start, inside the name, then its hint. */
function score(choice: WebRouteChoice, query: string): number {
  const name = fold(choice.label)
  const hint = fold(choice.hint)
  const terms = fold(query).split(/\s+/).filter(Boolean)
  if (terms.length === 0) {
    return 1
  }
  if (name.split(/\s+/).filter(Boolean).join(' ') === terms.join(' ')) {
    return 200
  }
  let total = 0
  for (const term of terms) {
    let points = 0
    if (name.startsWith(term)) {
      points = 100
    } else if (name.split(WORD_BREAKS).some((word) => word.startsWith(term))) {
      points = 80
    } else if (name.includes(term)) {
      points = 60
    } else if (hint.split(WORD_BREAKS).some((word) => word.startsWith(term))) {
      points = 35
    } else if (hint.includes(term)) {
      points = 20
    }
    if (points === 0) {
      return 0
    }
    total += points
  }
  return total / terms.length
}

export function filterWebRouteChoices(
  choices: readonly WebRouteChoice[],
  query: string
): WebRouteChoice[] {
  if (!query.trim()) {
    return [...choices]
  }
  return choices
    .map((choice, order) => ({ choice, order, points: score(choice, query) }))
    .filter((entry) => entry.points > 0)
    .sort((a, b) => b.points - a.points || a.order - b.order)
    .map((entry) => entry.choice)
}
