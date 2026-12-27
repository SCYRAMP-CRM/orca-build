import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { HtmlTagDescriptor, Plugin } from 'vite'
import { createWebAppManifestPlugin } from '../../../build-plugins/web-app-manifest'

const root = resolve(__dirname, '../../../../src/renderer')

function run() {
  const plugin = createWebAppManifestPlugin() as Plugin & {
    configResolved: (config: { root: string }) => void
    buildStart: (this: unknown) => void
    transformIndexHtml: {
      handler: (html: string, context: { filename: string }) => HtmlTagDescriptor[]
    }
  }
  const emitted: { fileName: string; source: Buffer }[] = []
  plugin.configResolved({ root })
  plugin.buildStart.call({ emitFile: vi.fn((file) => emitted.push(file)) })
  const tagsFor = (filename: string): HtmlTagDescriptor[] =>
    plugin.transformIndexHtml.handler('', { filename })
  return { emitted, tagsFor }
}

describe('web app manifest build plugin', () => {
  it('emits the manifest and its icons into assets/ under hashed names, with the right bytes', () => {
    const { emitted } = run()
    const names = emitted.map((file) => file.fileName)
    expect(
      names.every((name) =>
        /^assets\/orca-app-[a-z0-9-]+-[0-9a-f]{8}\.(png|webmanifest)$/.test(name)
      )
    ).toBe(true)
    expect(names.filter((name) => name.endsWith('.png'))).toHaveLength(4)
    const manifestFile = emitted.find((file) => file.fileName.endsWith('.webmanifest'))
    const manifest = JSON.parse(String(manifestFile?.source)) as { icons: { src: string }[] }
    for (const icon of manifest.icons) {
      expect(names).toContain(`assets/${icon.src.slice(2)}`)
    }
    for (const png of emitted.filter((file) => file.fileName.endsWith('.png'))) {
      expect(png.source.subarray(1, 4).toString()).toBe('PNG')
    }
  })

  it('links them from web-index.html only, never from the desktop pages', () => {
    const { tagsFor } = run()
    const tags = tagsFor(`${root.replaceAll('\\', '/')}/web-index.html`)
    expect(tags.map((tag) => tag.attrs?.rel)).toEqual(['manifest', 'apple-touch-icon', 'icon'])
    expect(tags[0].attrs?.crossorigin).toBe('use-credentials')
    expect(tags.every((tag) => String(tag.attrs?.href).startsWith('./assets/orca-app-'))).toBe(true)
    for (const page of ['index.html', 'popout.html', 'space.html']) {
      expect(tagsFor(`${root.replaceAll('\\', '/')}/${page}`)).toEqual([])
    }
  })
})
