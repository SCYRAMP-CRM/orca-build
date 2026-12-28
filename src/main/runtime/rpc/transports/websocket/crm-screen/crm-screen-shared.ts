// Why: the calls and the page server of the CRM screens are the ones Orca Dev uses. They live as plain files in
// config/scripts/crm-screen (shipped with a release, unlike the Dev connector's folder) and are loaded from there, so there is
// one version of them. A computer where the folder is missing says so plainly and Orca carries on.
import { existsSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { ScreenGate, ScreenSession } from './crm-screen-gate'

const SHARED_FOLDER = ['config', 'scripts', 'crm-screen']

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
export function findSharedFolder(from: string): string | null {
  let dir = from
  for (let step = 0; step < 12; step += 1) {
    const candidate = join(dir, ...SHARED_FOLDER)
    if (existsSync(join(candidate, 'sam-crm-api.mjs'))) {
      return candidate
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
  const folder = findSharedFolder(fileURLToPath(new URL('.', import.meta.url)))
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
