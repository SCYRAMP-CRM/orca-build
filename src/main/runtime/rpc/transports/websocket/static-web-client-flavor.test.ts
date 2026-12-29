import { describe, expect, it } from 'vitest'
import { nameWebManifest, stampWebIndex } from './static-web-client-handler'

const PAGE =
  '<!doctype html><html><head><meta charset="utf-8" /><meta name="apple-mobile-web-app-title" content="Bhole AI" /><title>Bhole AI Web</title></head><body></body></html>'

describe('the page names the app that serves it', () => {
  it('a Build host puts the flavor and the full name in the page', () => {
    const html = stampWebIndex(PAGE, 'build')
    expect(html).toContain('<meta name="orca-app-flavor" content="build" />')
    expect(html).toContain('<title>Bhole AI Build</title>')
    expect(html).toContain('content="Bhole AI Build"')
  })

  it('a Dev host says dev', () => {
    expect(stampWebIndex(PAGE, 'dev')).toContain('<title>Bhole AI Dev</title>')
  })

  it('a host that does not know leaves the plain page', () => {
    const html = stampWebIndex(PAGE, null)
    expect(html).not.toContain('orca-app-flavor')
    expect(html).toContain('<title>Bhole AI Web</title>')
  })

  it('the installed web app gets the same full name, everything else stays', () => {
    const named = JSON.parse(
      nameWebManifest(JSON.stringify({ name: 'Bhole AI', short_name: 'Bhole AI', start_url: '../', scope: '../' }), 'build')
    )
    expect(named).toMatchObject({ name: 'Bhole AI Build', short_name: 'Bhole AI Build', start_url: '../', scope: '../' })
  })
})
