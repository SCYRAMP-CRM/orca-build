// Why: the voice (the Call button of a chat, under /orca-voice) is answered by this server itself, for the person signed in through
// the localhost CRM entry (local-entry), exactly like the Files page: no second sign-in, and nothing of the sign-in ever goes to the
// voice service. The calls and the voice service's lifecycle are the shared module config/voice-layer/voice-route.mjs
// that Orca Dev's connector also uses; what is added here is only who may enter, where the release's own runner is, and that the
// Claude subscription is lent by this server (voiceClaude.*, see claude-subscriptions/voice-claude-talks.ts), so no token ever
// reaches the voice service, the page or a file.
//
// The voice service is a separate process on loopback (config/voice-layer/runner.mjs). It starts with the first call (or when the
// page asks to warm it), stops after 30 minutes without a call, when its sign-in ends, and with this server.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { createRequestOriginStore, findReleaseFile } from './crm-screen-shared'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  VOICE_SERVICE_KEY,
  VOICE_SERVICE_KEY_ENV
} from '../../../../../claude-subscriptions/voice-service-key'
import type { LocalEntry } from '../local-entry/local-entry'
import { brandText } from '../../../../../../shared/app-brand/app-brand'

const BASE = '/orca-voice'
// Used only if a request has no origin the entry accepts (the route then refuses it before it asks).
const NO_ORIGIN = 'https://invalid.invalid'

type VoiceHandle = {
  handle(
    request: IncomingMessage,
    response: ServerResponse,
    session: unknown,
    address?: unknown
  ): Promise<boolean>
  stop(): void
  warm(): Promise<boolean>
  revoked(session: unknown): Promise<void>
}

export type VoiceScreenOptions = {
  /** The profile folder (ORCA_USER_DATA): holds voice.json (python, the models) and the server's runtime file. */
  profile: string | undefined
  entry: () => Pick<
    LocalEntry,
    'enabled' | 'crmSession' | 'crmOrigin' | 'crmSessionAlive' | 'onSessionEnded'
  > | null
  log?: (message: string) => void
  /** Tests only: where the shared route and the voice service's runner are, and what the runner is started with. */
  files?: { route: string; runner: string }
  runnerArgs?: string[]
  idleMs?: number
  checkMs?: number
}

export { findReleaseFile }

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  })
  response.end(JSON.stringify(body))
}

export function createVoiceScreen(options: VoiceScreenOptions) {
  const log = options.log ?? ((message: string) => console.warn(`[voice] ${message}`))
  // One stable object per sign-in, so the route can tell which sign-in began a talk (and end it when that sign-in ends).
  const sessions = new Map<string, { hash: string; person: string; owner: true }>()
  const { originOf, rememberOrigin } = createRequestOriginStore(NO_ORIGIN)
  let unsubscribe: (() => void) | null = null
  let loaded: Promise<VoiceHandle | null> | null = null

  async function files(): Promise<{ route: string; runner: string } | null> {
    if (options.files) {
      return options.files
    }
    const here = fileURLToPath(new URL('.', import.meta.url))
    const [route, runner] = await Promise.all([
      findReleaseFile(here, ['config', 'voice-layer'], 'voice-route.mjs'),
      findReleaseFile(here, ['config', 'voice-layer'], 'runner.mjs')
    ])
    return route && runner ? { route, runner } : null
  }

  function route(): Promise<VoiceHandle | null> {
    loaded ??= (async () => {
      const found = await files()
      if (!found || !options.profile) {
        return null
      }
      const module = (await import(pathToFileURL(found.route).href)) as {
        createVoiceRoute(settings: Record<string, unknown>): VoiceHandle
      }
      return module.createVoiceRoute({
        configFile: join(options.profile, 'voice.json'),
        publicOrigin: NO_ORIGIN,
        // The address the request came in by, as the entry accepts it (http on this computer, https on a listed name).
        originOf,
        // Only called for a request that already passed every check below.
        canUse: () => true,
        log,
        // The runner is the one in the running release, never a path from a settings file.
        runner: found.runner,
        runnerEnv: {
          // This server is Electron: its own program runs the runner as plain Node.
          ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
          // Only this voice service may take a talk over for the owner's call (voice-service-key.ts).
          [VOICE_SERVICE_KEY_ENV]: VOICE_SERVICE_KEY
        },
        // Claude is lent by this server over its own socket: the voice service holds no token and starts no Claude.
        runnerArgs: options.runnerArgs ?? [
          '--claude-from-orca',
          '--orca-user-data',
          options.profile
        ],
        ...(options.idleMs ? { idleMs: options.idleMs } : {}),
        ...(options.checkMs ? { checkMs: options.checkMs } : {})
      })
    })().catch((error: unknown) => {
      log(`route not loaded: ${error instanceof Error ? error.message : String(error)}`)
      loaded = null
      return null
    })
    return loaded
  }

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const path = (request.url ?? '').split('?', 1)[0]
    const status = request.method === 'GET' && path === `${BASE}/status`
    const site = request.headers['sec-fetch-site']
    if (site === 'same-site' || site === 'cross-site') {
      json(response, 403, { code: 'foreign_origin', message: 'Not available to this page.' })
      return
    }
    const entry = options.entry()
    const verifiedOrigin = await entry?.crmOrigin(request)
    const info = (await entry?.crmSession(request)) ?? null
    if (!info) {
      // Asking whether there is voice is not an error for someone who is not signed in: there is none for them.
      if (status) {
        json(response, 200, { voice: false })
      } else {
        json(response, 401, {
          error: brandText('Sign in to Orca first.'),
          code: 'sign_in_required'
        })
      }
      return
    }
    // Every call needs the page's own second value, which a copied cookie lacks.
    if (!info.bound) {
      if (status) {
        json(response, 200, { voice: false })
      } else {
        response.writeHead(401, { 'Cache-Control': 'no-store', 'X-Orca-Bind': 'required' }).end()
      }
      return
    }
    const ready = await route()
    if (!ready) {
      if (status) {
        json(response, 200, { voice: false })
      } else {
        json(response, 503, { code: 'not_installed', message: 'The voice is not installed here.' })
      }
      return
    }
    if (!(await entry?.crmSessionAlive(info.hash))) {
      if (status) {
        json(response, 200, { voice: false })
      } else {
        json(response, 401, {
          error: brandText('Sign in to Orca first.'),
          code: 'sign_in_required'
        })
      }
      return
    }
    rememberOrigin(request, verifiedOrigin)
    // A sign-in that ends ends the talk it began.
    unsubscribe ??=
      entry?.onSessionEnded((ended) => {
        const session = sessions.get(ended.id)
        sessions.delete(ended.id)
        if (session) {
          void ready.revoked(session).catch(() => {})
        }
      }) ?? null
    let session = sessions.get(info.hash)
    if (!session) {
      // `person` tells the voice service whose voice print to use (the route hashes it; it goes nowhere else).
      // `crmSession` answers only for the owner's own sign-in, so this one is the owner's: the library may answer in the call (item 363).
      session = { hash: info.hash, person: `${info.organizationId}:${info.userId}`, owner: true }
      sessions.set(info.hash, session)
    }
    const handled = await ready.handle(request, response, session)
    if (!handled && !response.headersSent) {
      response.writeHead(404, { 'Cache-Control': 'no-store' }).end()
    }
  }

  return {
    /** True for the voice's own addresses while the CRM entry is on: everything under /orca-voice is answered here. */
    async handles(request: IncomingMessage): Promise<boolean> {
      const path = (request.url ?? '').split('?', 1)[0]
      if (path !== BASE && !path.startsWith(`${BASE}/`)) {
        return false
      }
      return Boolean(options.profile) && Boolean(await options.entry()?.enabled())
    },

    async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
      try {
        await answer(request, response)
      } catch (error) {
        log(`request failed: ${error instanceof Error ? error.message : 'error'}`)
        if (!response.headersSent) {
          json(response, 503, {
            code: 'voice_unavailable',
            message: 'The voice cannot answer right now.'
          })
        } else {
          response.destroy()
        }
      }
    },

    /** Starts the voice service now, so the first call does not wait for the speech models. */
    async warm(): Promise<boolean> {
      return (await route())?.warm() ?? false
    },

    /** The server's own stop: the voice service ends with it. */
    close(): void {
      unsubscribe?.()
      unsubscribe = null
      sessions.clear()
      void loaded?.then((ready) => ready?.stop()).catch(() => {})
    }
  }
}

export type VoiceScreen = ReturnType<typeof createVoiceScreen>
