// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { APP_RAIL_DESTINATION_IDS } from '@/components/app-rail/app-rail-layout'
import { getCmdJQuickActions } from '@/components/cmd-j/quick-actions'
import { translate } from '@/i18n/i18n'
import { buildWebFeatureCatalog } from './web-feature-catalog'
import {
  matchesWebDevDestination,
  resolveWebRoute,
  WEB_DEV_DESTINATIONS,
  WEB_ROUTES,
  webDevDestinationUrl,
  webRouteUrl
} from './web-route'

it('keeps registered features unique and internal destinations compatible with production routing', () => {
  const meta = document.createElement('meta')
  meta.name = 'orca-crm-gated'
  meta.content = 'dev'
  document.head.append(meta)
  try {
    const catalog = buildWebFeatureCatalog(translate, true)
    const ids = catalog.map((entry) => entry.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of [
      // The Files page is listed only where the owner has switched it on (files-enabled.ts).
      ...WEB_ROUTES.filter((route) => route !== 'files').map((route) => `web:${route}`),
      ...APP_RAIL_DESTINATION_IDS.map((route) => `rail:${route}`),
      ...getCmdJQuickActions().map((command) => `command:${command.id}`)
    ]) {
      expect(ids).toContain(id)
    }
    expect(
      catalog
        .flatMap(({ destination }) =>
          destination && 'devPage' in destination ? [destination.devPage] : []
        )
        .sort()
    ).toEqual(Object.keys(WEB_DEV_DESTINATIONS).sort())

    for (const { destination, status } of catalog) {
      if (!destination) {
        continue
      }
      expect(status).not.toBe('planned')
      if ('route' in destination) {
        const url = new URL(webRouteUrl('/preview/', destination.route), 'https://example.test')
        expect(resolveWebRoute(url)).toBe(destination.route)
      } else {
        const { devPage } = destination
        const url = new URL(webDevDestinationUrl('/preview/', devPage), 'https://example.test')
        expect(resolveWebRoute(url)).toBe(WEB_DEV_DESTINATIONS[devPage].route)
        expect(matchesWebDevDestination(url.searchParams, devPage)).toBe(true)
      }
    }
  } finally {
    meta.remove()
  }
  expect(
    buildWebFeatureCatalog(translate, false).some(
      ({ destination }) => destination && 'devPage' in destination
    )
  ).toBe(false)
})
