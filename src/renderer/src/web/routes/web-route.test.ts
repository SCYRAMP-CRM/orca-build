import { describe, expect, it, vi } from 'vitest'
import {
  canonicalizeWebClientLocation,
  resolveWebRoute,
  webRoutePath,
  webRouteUrl
} from './web-route'

const offerHash = `#pairing=${encodeURIComponent(
  `orca://pair?code=${Buffer.from(
    JSON.stringify({ v: 2, endpoint: 'ws://127.0.0.1:6768', deviceToken: 't', publicKeyB64: 'k' })
  ).toString('base64url')}`
)}`

function canonicalize(pathname: string, search = '', hash = ''): string | null {
  const replaceState = vi.fn()
  canonicalizeWebClientLocation({ pathname, search, hash }, {
    state: null,
    replaceState
  } as unknown as History)
  return replaceState.mock.calls[0]?.[2] ?? null
}

describe('web routes', () => {
  it('opens Orca at the site root, on its own path and on legacy client paths', () => {
    expect(resolveWebRoute({ pathname: '/', search: '', hash: '' })).toBe('orca')
    expect(resolveWebRoute({ pathname: '/', search: '', hash: '#section' })).toBe('orca')
    expect(resolveWebRoute({ pathname: '/', search: '', hash: offerHash })).toBe('orca')
    expect(resolveWebRoute({ pathname: '/orca', search: '', hash: '' })).toBe('orca')
    expect(resolveWebRoute({ pathname: '/orca/', search: '', hash: '' })).toBe('orca')
    expect(resolveWebRoute({ pathname: '/web-index.html', search: '', hash: '' })).toBe('orca')
  })

  it('reaches Home only through its own address', () => {
    expect(resolveWebRoute({ pathname: '/', search: '?page=home', hash: '' })).toBe('home')
    expect(resolveWebRoute({ pathname: '/preview/', search: '?page=home', hash: '' })).toBe('home')
    expect(resolveWebRoute({ pathname: '/', search: '?page=other', hash: '' })).toBe('orca')
    expect(resolveWebRoute({ pathname: '/orca', search: '?page=home', hash: '' })).toBe('orca')
    expect(resolveWebRoute({ pathname: '/', search: '?page=devices', hash: '' })).toBe('devices')
  })

  it('keeps routes under the mount the client is served from', () => {
    expect(webRoutePath('/preview/', 'orca')).toBe('/preview/orca')
    expect(webRoutePath('/preview/orca', 'home')).toBe('/preview/')
    expect(webRoutePath('/preview/web-index.html', 'home')).toBe('/preview/')
    expect(webRouteUrl('/orca', 'home')).toBe('/?page=home')
    expect(webRouteUrl('/preview/orca', 'home')).toBe('/preview/?page=home')
    expect(webRouteUrl('/', 'orca')).toBe('/orca')
    expect(webRouteUrl('/orca', 'devices')).toBe('/?page=devices')
    expect(webRouteUrl('/preview/orca', 'devices')).toBe('/preview/?page=devices')
  })

  it('moves an old web-index.html link to /orca and keeps its query and pairing fragment', () => {
    expect(canonicalize('/web-index.html', '?from=chat', offerHash)).toBe(
      `/orca?from=chat${offerHash}`
    )
    expect(canonicalize('/web-index.html')).toBe('/orca')
    expect(canonicalize('/preview/web-index.html', '', offerHash)).toBe(`/preview/orca${offerHash}`)
  })

  it('moves the site root, with or without a pairing link, to /orca', () => {
    expect(canonicalize('/', '', offerHash)).toBe(`/orca${offerHash}`)
    expect(canonicalize('/')).toBe('/orca')
    expect(canonicalize('/', '', '#section')).toBe('/orca#section')
  })

  it('leaves clean Orca, Home and nested-orca locations alone', () => {
    expect(canonicalize('/orca', '', offerHash)).toBeNull()
    expect(canonicalize('/', '?page=home')).toBeNull()
    expect(canonicalize('/', '?page=devices')).toBeNull()
    expect(canonicalize('/orca/web-index.html', '', offerHash)).toBeNull()
  })
})
