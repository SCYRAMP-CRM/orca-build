// Why: the calls and the page server of the CRM screens are the ones Orca Dev uses. They live as plain files in
// config/scripts/crm-screen (shipped with a release, unlike the Dev connector's folder) and are loaded from there, so there is
// one version of them. A computer where the folder is missing says so plainly and Orca carries on.
import { access } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { ScreenGate, ScreenSession } from './crm-screen-gate'

const SHARED_FOLDER = ['config', 'scripts', 'crm-screen']

/** Shared screen handlers read the fresh origin of this request without redoing admission. */
export function createRequestOriginStore(fallback: string) {
  const origins = new WeakMap<IncomingMessage, string>()
  return {
    originOf: (request: IncomingMessage): string => origins.get(request) ?? fallback,
    rememberOrigin(request: IncomingMessage, origin: string | null | undefined): void {
      if (origin) {
        origins.set(request, origin)
      }
    }
  }
}

export type Handler = (
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  session: ScreenSession
) => Promise<void>
export type Pages = {
  buildId(): string | null
  serve(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
    session: ScreenSession,
    id: string
  ): Promise<void>
  close(): Promise<void>
}
export type Shared = {
  createSamCrmApi(options: {
    gate: ScreenGate
    publicOrigin: string
    originOf: (request: IncomingMessage) => string
  }): Handler
  createSamCrmRuntime(options: Record<string, unknown>): Pages
  inSamCrm(pathname: string): boolean
  inSamCrmApi(pathname: string): boolean
  samCrmShellUrl(url: URL): string
  BIND_SCRIPT: string
}

/** The folder the shared CRM screen modules are in: next to this server's own files in a release, or in the source tree. */
export async function findSharedFolder(from: string): Promise<string | null> {
  const entry = await findReleaseFile(from, SHARED_FOLDER, 'sam-crm-api.mjs')
  return entry ? dirname(entry) : null
}

export async function findReleaseFile(
  from: string,
  segments: readonly string[],
  marker: string
): Promise<string | null> {
  let dir = from
  for (let step = 0; step < 12; step += 1) {
    const candidate = join(dir, ...segments, marker)
    try {
      await access(candidate)
      return candidate
    } catch {
      // Continue toward the release root when the file is absent at this level.
    }
    const up = dirname(dir)
    if (up === dir) {
      break
    }
    dir = up
  }
  return null
}

export async function loadShared(): Promise<Shared | null> {
  const folder = await findSharedFolder(fileURLToPath(new URL('.', import.meta.url)))
  if (!folder) {
    return null
  }
  const load = (name: string): Promise<Record<string, unknown>> =>
    import(pathToFileURL(join(folder, name)).href) as Promise<Record<string, unknown>>
  const [api, runtime, paths, bind] = await Promise.all([
    load('sam-crm-api.mjs'),
    load('sam-crm-runtime.mjs'),
    load('sam-crm-paths.mjs'),
    load('local-bind-script.mjs')
  ])
  return {
    createSamCrmApi: api.createSamCrmApi,
    createSamCrmRuntime: runtime.createSamCrmRuntime,
    inSamCrm: paths.inSamCrm,
    inSamCrmApi: paths.inSamCrmApi,
    samCrmShellUrl: paths.samCrmShellUrl,
    BIND_SCRIPT: bind.BIND_SCRIPT
  } as Shared
}
