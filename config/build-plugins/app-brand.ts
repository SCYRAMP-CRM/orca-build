import { brandText } from '../../src/shared/app-brand/app-brand'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

const WRAPPER = resolve('src/renderer/src/lib/app-brand-toast.ts')
const normalized = (path: string): string => path.replace(/\\/g, '/')

/**
 * Loads src/renderer/src/lib/app-brand-toast.ts wherever the renderer or web client imports 'sonner', so toasts say this app's
 * name (shared/app-brand). The wrapper itself still gets the real package. Build-time only: tests and type checks use 'sonner'.
 */
export function createAppBrandToastPlugin(): Plugin {
  return {
    name: 'orca-app-brand-toast',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (source !== 'sonner' || !importer || normalized(importer) === normalized(WRAPPER)) {
        return null
      }
      return this.resolve(WRAPPER, importer, { ...options, skipSelf: true })
    }
  }
}

/** The page titles and the home-screen name in the html pages (index, web-index, popout, space) say this app's name. */
export function createAppBrandHtmlPlugin(): Plugin {
  return {
    name: 'orca-app-brand-html',
    transformIndexHtml: { order: 'pre', handler: (html: string) => brandText(html) }
  }
}
