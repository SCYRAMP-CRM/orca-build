// Why: the Files page (/files in the web app) reads and, when the owner allows it, saves new versions of the CRM's project
// files, for the person signed in through the localhost CRM entry (local-entry), with that same sign-in: no second login. The
// calls, the rules (project access and edit right worked out on every request, never delete/rename/move) and the storage
// are the shared modules in config/scripts/crm-screen/files-*.mjs, the same ones Orca Dev's connector mounts. What is added
// here is only who may enter (the entry's session) and the two owner switches in the profile folder (files-page.json).
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { LocalEntry } from '../local-entry/local-entry'
import { createScreenGate, type ScreenSession } from './crm-screen-gate'
import { createRequestOriginStore, findSharedFolder } from './crm-screen-shared'
import { brandText } from '../../../../../../shared/app-brand/app-brand'

const BASE = '/orca-files'
// Used only if a request has no origin the entry accepts (the routes refuse such a write before they ask).
const NO_ORIGIN = 'https://invalid.invalid'

type Switches = { show: boolean; saving: boolean; state: string; problem: string | null }
type FilesHandler = (
  request: IncomingMessage,
  response: ServerResponse,
  session: ScreenSession
) => Promise<boolean>
type FilesModules = {
  createFilesRoutes(options: Record<string, unknown>): FilesHandler
  createSettingsReader(dir: string | undefined, now?: () => number): () => Switches
  createMappingReader(file: string): () => unknown
  createStore(): unknown
  MAPPING_FILE: string
}

export type FilesScreenOptions = {
  profile: string | undefined
  entry: () => Pick<
    LocalEntry,
    'enabled' | 'crmSession' | 'crmSessionAlive' | 'endCrmSession' | 'crmOrigin'
  > | null
  crmFetch?: typeof fetch
  now?: () => number
}

async function loadFiles(): Promise<FilesModules | null> {
  const folder = await findSharedFolder(fileURLToPath(new URL('.', import.meta.url)))
  if (!folder) {
    return null
  }
  const load = (name: string): Promise<Record<string, unknown>> =>
    import(pathToFileURL(join(folder, name)).href) as Promise<Record<string, unknown>>
  const [routes, settings, mapping, store] = await Promise.all([
    load('files-routes.mjs'),
    load('files-settings.mjs'),
    load('files-mapping.mjs'),
    load('files-store.mjs')
  ])
  return {
    createFilesRoutes: routes.createFilesRoutes,
    createSettingsReader: settings.createSettingsReader,
    MAPPING_FILE: settings.MAPPING_FILE,
    createMappingReader: mapping.createMappingReader,
    createStore: store.createStore
  } as FilesModules
}

function json(
  response: ServerResponse,
  status: number,
  body: unknown,
  extra?: Record<string, string>
): void {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extra
  })
  response.end(JSON.stringify(body))
}

export function createFilesScreen(options: FilesScreenOptions) {
  const gate = createScreenGate(options.entry, options.crmFetch)
  const { originOf, rememberOrigin } = createRequestOriginStore(NO_ORIGIN)
  let loaded: Promise<{
    modules: FilesModules
    settings: () => Switches
    handler: FilesHandler
  } | null> | null = null

  function parts(): NonNullable<typeof loaded> {
    loaded ??= loadFiles()
      .then((modules) => {
        if (!modules) {
          return null
        }
        const settings = modules.createSettingsReader(options.profile, options.now)
        const handler = modules.createFilesRoutes({
          gate,
          publicOrigin: NO_ORIGIN,
          originOf,
          mapping: modules.createMappingReader(join(options.profile ?? '', modules.MAPPING_FILE)),
          store: modules.createStore(),
          settings
        })
        return { modules, settings, handler }
      })
      .catch((error: unknown) => {
        console.warn(
          '[files-page] modules not loaded:',
          error instanceof Error ? error.message : String(error)
        )
        loaded = null
        return null
      })
    return loaded
  }

  // Start loading shared modules once. The first Files request waits for that same load.
  void parts()

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const ready = await parts()
    if (!ready) {
      json(response, 503, {
        code: 'not_installed',
        message: 'The Files page is not installed here.'
      })
      return
    }
    const site = request.headers['sec-fetch-site']
    if (site === 'same-site' || site === 'cross-site') {
      json(response, 403, { code: 'foreign_origin', message: 'Not available to this page.' })
      return
    }
    const entry = options.entry()
    const verifiedOrigin = await entry?.crmOrigin(request)
    const info = (await entry?.crmSession(request)) ?? null
    if (!info) {
      json(response, 401, { error: brandText('Sign in to Orca first.'), code: 'sign_in_required' })
      return
    }
    // Every call needs the page's own second value, which a copied cookie lacks. The one exception is the download itself,
    // a plain browser navigation that cannot carry it: it presents a one-use ticket the page asked for with the value.
    const path = (request.url ?? '').split('?', 1)[0]
    const download = request.method === 'GET' && path === `${BASE}/download`
    if (!info.bound && !download) {
      response.writeHead(401, { 'Cache-Control': 'no-store', 'X-Orca-Bind': 'required' }).end()
      return
    }
    rememberOrigin(request, verifiedOrigin)
    const session = gate.sessionOf(info, request)
    const handled = await ready.handler(request, response, session)
    if (!handled && !response.headersSent) {
      response.writeHead(404, { 'Cache-Control': 'no-store' }).end()
    }
  }

  return {
    /** True for the page's own addresses while the CRM entry is on and the owner has switched the page on (or the switch file is broken, so it can say so). */
    async handles(request: IncomingMessage): Promise<boolean> {
      const path = (request.url ?? '').split('?', 1)[0]
      if (path !== BASE && !path.startsWith(`${BASE}/`)) {
        return false
      }
      if (!options.profile || !(await options.entry()?.enabled())) {
        return false
      }
      const current = (await parts())?.settings()
      return current ? current.show || current.state === 'bad' : false
    },

    async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
      try {
        await answer(request, response)
      } catch (error) {
        console.warn(
          '[files-page] request failed:',
          error instanceof Error ? error.message : 'error'
        )
        if (!response.headersSent) {
          json(response, 503, {
            code: 'crm_unavailable',
            message: 'The Files page cannot answer right now.'
          })
        } else {
          response.destroy()
        }
      }
    },

    /** Ends in-flight calls (the server's own stop). */
    close(): void {
      gate.close()
    }
  }
}

export type FilesScreen = ReturnType<typeof createFilesScreen>
