import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { HtmlTagDescriptor, Plugin } from 'vite'
import { buildWebAppManifest } from '../../src/shared/web-client/web-app-manifest'

const ICON_DIR = 'assets/web-app'
const ICONS = {
  any192: 'icon-192.png',
  any512: 'icon-512.png',
  maskable512: 'icon-maskable-512.png',
  apple180: 'apple-touch-icon-180.png'
} as const

const hashed = (stem: string, extension: string, bytes: Buffer): string =>
  `orca-app-${stem}-${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.${extension}`

/**
 * Puts the web app manifest and its icons into the web client's `assets/` folder (the one folder the server already serves
 * without sign-in, so a browser that fetches the manifest without cookies still gets it) under names that carry a hash of their
 * bytes, and links them from `web-index.html` only. The desktop pages (index, popout, space) get nothing.
 * There is no service worker: nothing is cached, so an installed app always loads the current release.
 */
export function createWebAppManifestPlugin(): Plugin {
  let files: { name: string; source: Buffer }[] = []
  let tags: HtmlTagDescriptor[] = []
  let root = process.cwd()
  return {
    name: 'orca-web-app-manifest',
    apply: 'build',
    configResolved(config) {
      root = config.root
    },
    buildStart() {
      const read = (name: string): Buffer => readFileSync(join(root, ICON_DIR, name))
      const names: Record<keyof typeof ICONS, string> = {
        any192: hashed('icon-192', 'png', read(ICONS.any192)),
        any512: hashed('icon-512', 'png', read(ICONS.any512)),
        maskable512: hashed('icon-maskable', 'png', read(ICONS.maskable512)),
        apple180: hashed('apple-touch-icon', 'png', read(ICONS.apple180))
      }
      const manifest = Buffer.from(`${JSON.stringify(buildWebAppManifest(names), null, 2)}\n`)
      const manifestName = hashed('manifest', 'webmanifest', manifest)
      files = [
        { name: names.any192, source: read(ICONS.any192) },
        { name: names.any512, source: read(ICONS.any512) },
        { name: names.maskable512, source: read(ICONS.maskable512) },
        { name: names.apple180, source: read(ICONS.apple180) },
        { name: manifestName, source: manifest }
      ]
      tags = [
        // use-credentials: a browser fetches a manifest without cookies unless told, and a host in front that asks for a sign-in
        // would then answer the manifest with its sign-in page. Same origin, so it costs nothing where no cookie is needed.
        {
          tag: 'link',
          attrs: {
            rel: 'manifest',
            href: `./assets/${manifestName}`,
            crossorigin: 'use-credentials'
          }
        },
        {
          tag: 'link',
          attrs: { rel: 'apple-touch-icon', sizes: '180x180', href: `./assets/${names.apple180}` }
        },
        {
          tag: 'link',
          attrs: {
            rel: 'icon',
            type: 'image/png',
            sizes: '192x192',
            href: `./assets/${names.any192}`
          }
        }
      ].map((tag) => ({ ...tag, injectTo: 'head' }) as HtmlTagDescriptor)
      for (const file of files) {
        this.emitFile({ type: 'asset', fileName: `assets/${file.name}`, source: file.source })
      }
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, context) {
        return context.filename.replaceAll('\\', '/').endsWith('/web-index.html') ? tags : []
      }
    }
  }
}
