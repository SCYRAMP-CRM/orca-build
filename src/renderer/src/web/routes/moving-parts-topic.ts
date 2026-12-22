import type { Translate } from '@/i18n/use-translate'

export type ComparisonTopic = {
  id: string
  title: (t: Translate) => string
  content: (t: Translate) => {
    note: string
    columns: string[]
    rows: string[][]
  }
}
