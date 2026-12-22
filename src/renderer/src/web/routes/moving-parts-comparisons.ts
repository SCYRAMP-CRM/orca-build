import type { Translate } from '@/i18n/use-translate'
import { accessTopics } from './moving-parts-access-topics'
import { architectureTopics } from './moving-parts-architecture-topics'
import type { MovingPartsStep as Step } from './MovingPartsStepTabs'
import type { ComparisonTopic } from './moving-parts-topic'
import { deliveryTopics } from './moving-parts-delivery-topics'
import { networkTopics } from './moving-parts-network-topics'
import { projectsTopics } from './moving-parts-projects-topics'

export const comparisonGroups = [
  {
    label: (t: Translate) => t('web.movingParts.groupNetwork', 'Networking'),
    topics: [...networkTopics, ...deliveryTopics]
  },
  {
    label: (t: Translate) => t('web.movingParts.groupAccess', 'Files and access'),
    topics: accessTopics
  },
  {
    label: (t: Translate) => t('web.movingParts.groupArchitecture', 'Architecture'),
    topics: architectureTopics
  },
  {
    label: (t: Translate) => t('web.movingParts.groupProjects', 'Floors and data'),
    topics: projectsTopics
  }
]
export const comparisonTopics = comparisonGroups.flatMap((group) => group.topics)

export type Walkthrough = 'main' | Step
export type Section = Walkthrough | ComparisonTopic | 'storage'
const storagePages: readonly Section[] = [3, 'storage', 4]
export const SECTIONS: readonly Walkthrough[] = ['main', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
const comparisonPages: readonly Section[] = ['main', ...comparisonTopics]

export function sectionNavigation(section: Section) {
  const pages: readonly Section[] =
    typeof section === 'object' ? comparisonPages : section === 'storage' ? storagePages : SECTIONS
  const index = pages.indexOf(section)
  return { index, previous: pages[index - 1], next: pages[index + 1] }
}

export function readSection(): Section {
  const params = new URLSearchParams(window.location.search)
  const step = params.get('step')
  if (step === 'storage') {
    return 'storage'
  }
  const compare = params.get('compare')
  return (
    SECTIONS.find((section) => String(section) === step) ??
    comparisonTopics.find((topic) => topic.id === compare) ??
    'main'
  )
}

export function sectionHref(section: Section): string {
  const url = new URL(window.location.href)
  if (typeof section === 'number' || section === 'storage') {
    url.searchParams.delete('compare')
    url.searchParams.set('step', String(section))
  } else if (typeof section === 'object') {
    url.searchParams.delete('step')
    url.searchParams.set('compare', section.id)
  } else {
    url.searchParams.delete('step')
    url.searchParams.delete('compare')
  }
  return `${url.pathname}${url.search}${url.hash}`
}
